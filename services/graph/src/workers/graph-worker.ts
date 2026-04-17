import type postgres from "postgres";
import type { FastifyBaseLogger } from "fastify";
import type { GraphProcessingMessage } from "@pgverse/shared";
import { logPipelineEvent, notifyPipelineUpdate } from "@pgverse/shared";

/** Escape a string for use inside Cypher single-quoted literals */
function cypherEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

const POLL_INTERVAL_MS = 1_000;
const VISIBILITY_TIMEOUT_S = 60;

interface GraphWorker {
  start(): void;
  stop(): void;
}

export function createGraphWorker(sql: postgres.Sql, log: FastifyBaseLogger): GraphWorker {
  let running = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  async function poll(): Promise<void> {
    if (!running) return;

    try {
      const rows = await sql`
        SELECT msg_id, message
        FROM pgmq.read('graph_processing'::text, ${VISIBILITY_TIMEOUT_S}::integer, 1)
      `;

      const row = rows[0];
      if (!row) {
        timeoutId = setTimeout(() => void poll(), POLL_INTERVAL_MS);
        return;
      }

      const msgId = row.msg_id as number;
      const { articleId } = row.message as GraphProcessingMessage;
      const startTime = Date.now();

      log.info({ articleId }, "Building graph for article");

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
        timeoutId = setTimeout(() => void poll(), POLL_INTERVAL_MS);
        return;
      }

      // Load AGE extension for this session
      await sql`LOAD 'age'`;
      await sql`SET search_path = ag_catalog, "$user", public`;

      // Create Article node
      const titleSafe = cypherEscape(String(article.title ?? ""));
      const urlSafe = cypherEscape(String(article.url ?? ""));
      const sourceSafe = cypherEscape(String(article.source_id ?? ""));

      await sql.unsafe(`
        SELECT * FROM cypher('article_graph', $$
          MERGE (a:Article {id: '${articleId}'})
          SET a.title = '${titleSafe}',
              a.source = '${sourceSafe}',
              a.url = '${urlSafe}'
          RETURN a
        $$) AS (a agtype)
      `);

      // Create Author node + WROTE edge (if author exists)
      if (article.author) {
        const authorSafe = cypherEscape(String(article.author));
        await sql.unsafe(`
          SELECT * FROM cypher('article_graph', $$
            MERGE (auth:Author {name: '${authorSafe}'})
            MERGE (a:Article {id: '${articleId}'})
            MERGE (auth)-[:WROTE]->(a)
            RETURN auth
          $$) AS (auth agtype)
        `);
      }

      // Create Source node + FROM_SOURCE edge
      await sql.unsafe(`
        SELECT * FROM cypher('article_graph', $$
          MERGE (s:Source {id: '${sourceSafe}'})
          MERGE (a:Article {id: '${articleId}'})
          MERGE (a)-[:FROM_SOURCE]->(s)
          RETURN s
        $$) AS (s agtype)
      `);

      // Create Topic nodes + TAGGED_WITH edges
      const tags = (article.tags as string[]) ?? [];
      for (const tag of tags) {
        const tagSafe = cypherEscape(tag);
        await sql.unsafe(`
          SELECT * FROM cypher('article_graph', $$
            MERGE (t:Topic {name: '${tagSafe}'})
            MERGE (a:Article {id: '${articleId}'})
            MERGE (a)-[:TAGGED_WITH]->(t)
            RETURN t
          $$) AS (t agtype)
        `);
      }

      // Find similar articles via pgvector and create SIMILAR_TO edges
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

        for (const sim of similar) {
          const simScore = Number(sim.similarity);
          if (simScore > 0.7) {
            const simId = sim.article_id as string;
            await sql.unsafe(`
              SELECT * FROM cypher('article_graph', $$
                MERGE (a:Article {id: '${articleId}'})
                MERGE (b:Article {id: '${simId}'})
                MERGE (a)-[:SIMILAR_TO {score: ${simScore}}]->(b)
                RETURN a
              $$) AS (a agtype)
            `);
          }
        }
      }

      // Update article status
      await sql`
        UPDATE ingestion.articles
        SET processing_status = 'graphed'
        WHERE id = ${articleId}
      `;

      // Broadcast + log
      await notifyPipelineUpdate(sql, { stage: "graphed", articleId });
      await logPipelineEvent(sql, {
        service: "graph",
        eventType: "article_graphed",
        articleId,
        durationMs: Date.now() - startTime,
      });

      await sql`SELECT pgmq.delete('graph_processing'::text, ${msgId}::bigint)`;
      log.info({ articleId, durationMs: Date.now() - startTime }, "Graph built for article");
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
      timeoutId = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    }
  }

  return {
    start() {
      running = true;
      log.info("Graph worker started — polling pgmq 'graph_processing'");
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
