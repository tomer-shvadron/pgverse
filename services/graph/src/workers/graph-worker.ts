import type postgres from "postgres";
import type { FastifyBaseLogger } from "fastify";
import type { GraphProcessingMessage } from "@pgverse/shared";
import { logPipelineEvent, notifyPipelineUpdate } from "@pgverse/shared";

/** Escape a string for use inside Cypher single-quoted literals */
function cypherEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

const IDLE_POLL_MS = 200;
const BATCH_SIZE = 10;
const VISIBILITY_TIMEOUT_S = 60;

interface GraphWorker {
  start(): void;
  stop(): void;
}

export function createGraphWorker(sql: postgres.Sql, log: FastifyBaseLogger): GraphWorker {
  let running = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  async function graphOne(articleId: string, msgId: number): Promise<void> {
    const startTime = Date.now();

    // Fetch article + embedding
    const articles = await sql`
      SELECT a.id, a.title, a.author, a.source_id, a.tags, a.published_at, a.url,
             e.embedding
      FROM ingestion.articles a
      LEFT JOIN enrichment.article_embeddings e ON e.article_id = a.id
      WHERE a.id = ${articleId}
    `;

    const article = articles[0];
    if (!article) {
      log.warn({ articleId }, "Article not found — archiving");
      await sql`SELECT pgmq.archive('graph_processing'::text, ${msgId}::bigint)`;
      return;
    }

    const titleSafe = cypherEscape(String(article.title ?? ""));
    const urlSafe = cypherEscape(String(article.url ?? ""));
    const sourceSafe = cypherEscape(String(article.source_id ?? ""));
    const tags = (article.tags as string[]) ?? [];

    // Pre-fetch similar articles via pgvector BEFORE entering AGE transaction
    const simEdges: string[] = [];
    if (article.embedding) {
      const similar = await sql`
        SELECT article_id, 1 - (embedding <=> (
          SELECT embedding FROM enrichment.article_embeddings WHERE article_id = ${articleId}
        )) AS similarity
        FROM enrichment.article_embeddings
        WHERE article_id != ${articleId}
        ORDER BY embedding <=> (
          SELECT embedding FROM enrichment.article_embeddings WHERE article_id = ${articleId}
        )
        LIMIT 5
      `;

      for (const s of similar) {
        const simScore = Number(s.similarity);
        if (simScore > 0.7) {
          const simId = s.article_id as string;
          simEdges.push(
            `MERGE (b${simId.replace(/-/g, "")}:Article {id: '${simId}'}) MERGE (a)-[:SIMILAR_TO {score: ${simScore}}]->(b${simId.replace(/-/g, "")})`,
          );
        }
      }
    }

    // All AGE operations in a single transaction — guarantees same backend
    // connection through PgBouncer for LOAD + SET + all Cypher queries
    await sql.begin(async (tx) => {
      await tx`LOAD 'age'`;
      await tx`SET search_path = ag_catalog, "$user", public`;

      // Consolidate: Article + Source + Author in one Cypher call
      if (article.author) {
        const authorSafe = cypherEscape(String(article.author));
        await tx.unsafe(`
          SELECT * FROM cypher('article_graph', $$
            MERGE (a:Article {id: '${articleId}'})
            SET a.title = '${titleSafe}', a.source = '${sourceSafe}', a.url = '${urlSafe}'
            WITH a
            MERGE (s:Source {id: '${sourceSafe}'})
            MERGE (a)-[:FROM_SOURCE]->(s)
            WITH a
            MERGE (auth:Author {name: '${authorSafe}'})
            MERGE (auth)-[:WROTE]->(a)
            RETURN a
          $$) AS (a agtype)
        `);
      } else {
        await tx.unsafe(`
          SELECT * FROM cypher('article_graph', $$
            MERGE (a:Article {id: '${articleId}'})
            SET a.title = '${titleSafe}', a.source = '${sourceSafe}', a.url = '${urlSafe}'
            WITH a
            MERGE (s:Source {id: '${sourceSafe}'})
            MERGE (a)-[:FROM_SOURCE]->(s)
            RETURN a
          $$) AS (a agtype)
        `);
      }

      // Create all Topic nodes + TAGGED_WITH edges — batch tags in groups of 5
      // AGE doesn't support UNWIND, so we batch to reduce round-trips
      for (let i = 0; i < tags.length; i += 5) {
        const batch = tags.slice(i, i + 5);
        const merges = batch
          .map((tag, idx) => {
            const tagSafe = cypherEscape(tag);
            return `MERGE (t${idx}:Topic {name: '${tagSafe}'}) MERGE (a)-[:TAGGED_WITH]->(t${idx})`;
          })
          .join("\n            ");

        await tx.unsafe(`
          SELECT * FROM cypher('article_graph', $$
            MERGE (a:Article {id: '${articleId}'})
            WITH a
            ${merges}
            RETURN a
          $$) AS (a agtype)
        `);
      }

      // Create SIMILAR_TO edges (data pre-fetched above)
      if (simEdges.length > 0) {
        await tx.unsafe(`
          SELECT * FROM cypher('article_graph', $$
            MERGE (a:Article {id: '${articleId}'})
            WITH a
            ${simEdges.join("\n            ")}
            RETURN a
          $$) AS (a agtype)
        `);
      }
    });

    // Update status + broadcast + log — all in parallel
    await Promise.all([
      sql`UPDATE ingestion.articles SET processing_status = 'graphed' WHERE id = ${articleId}`,
      notifyPipelineUpdate(sql, { stage: "graphed", articleId }),
      logPipelineEvent(sql, {
        service: "graph",
        eventType: "article_graphed",
        articleId,
        durationMs: Date.now() - startTime,
      }),
    ]);

    await sql`SELECT pgmq.delete('graph_processing'::text, ${msgId}::bigint)`;
  }

  async function poll(): Promise<void> {
    if (!running) return;

    let hadMessages = false;

    try {
      const rows = await sql`
        SELECT msg_id, message
        FROM pgmq.read('graph_processing'::text, ${VISIBILITY_TIMEOUT_S}::integer, ${BATCH_SIZE})
      `;

      if (rows.length === 0) {
        timeoutId = setTimeout(() => void poll(), IDLE_POLL_MS);
        return;
      }

      hadMessages = rows.length === BATCH_SIZE;

      log.info({ batchSize: rows.length }, "Processing graph batch");

      // Process sequentially — AGE graph MERGE operations use exclusive
      // locks on vertices; parallel writes cause heavy lock contention.
      let failed = 0;
      for (const row of rows) {
        if (!running) break;
        try {
          const msgId = row.msg_id as number;
          const { articleId } = row.message as GraphProcessingMessage;
          await graphOne(articleId, msgId);
        } catch (err) {
          failed++;
          log.error({ err }, "Failed to build graph for article in batch");
        }
      }
      if (failed > 0) {
        log.warn({ failed, total: rows.length }, "Some graph builds failed in batch");
      }
    } catch (err) {
      log.error({ err }, "Graph worker error");
      await logPipelineEvent(sql, {
        service: "graph",
        eventType: "error",
        success: false,
        metadata: { error: String(err) },
      }).catch(() => {});
    }

    if (running) {
      if (hadMessages) {
        void poll();
      } else {
        timeoutId = setTimeout(() => void poll(), IDLE_POLL_MS);
      }
    }
  }

  return {
    start() {
      running = true;
      log.info(`Graph worker started — batch=${BATCH_SIZE}, polling pgmq 'graph_processing'`);
      void poll();
    },
    stop() {
      running = false;
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      log.info("Graph worker stopped");
    },
  };
}
