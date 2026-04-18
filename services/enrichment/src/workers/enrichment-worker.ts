import type postgres from "postgres";
import type { FastifyBaseLogger } from "fastify";
import type { ArticleProcessingMessage } from "@pgverse/shared";
import { logPipelineEvent, notifyPipelineUpdate } from "@pgverse/shared";
import { generateMockEmbedding } from "./mock-embedding.js";

/** When queue has messages, re-poll immediately. When empty, back off. */
const IDLE_POLL_MS = 200;
/** How many messages to read per poll cycle */
const BATCH_SIZE = 20;
const VISIBILITY_TIMEOUT_S = 30;

interface EnrichmentWorker {
  start(): void;
  stop(): void;
}

export function createEnrichmentWorker(sql: postgres.Sql, log: FastifyBaseLogger): EnrichmentWorker {
  let running = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  async function enrichOne(
    articleId: string,
    msgId: number,
  ): Promise<void> {
    const startTime = Date.now();

    // Fetch article
    const articles = await sql`
      SELECT id, title, body FROM ingestion.articles WHERE id = ${articleId}
    `;
    const article = articles[0];

    if (!article) {
      log.warn({ articleId }, "Article not found — archiving message");
      await sql`SELECT pgmq.archive('article_processing'::text, ${msgId}::bigint)`;
      return;
    }

    const title = article.title as string;
    const body = article.body as string;
    const searchContent = `${title} ${body}`;

    // Step 1: Full-Text Search + Trigram
    await sql`
      INSERT INTO enrichment.article_search (article_id, fts_vector, content)
      VALUES (
        ${articleId},
        to_tsvector('english', ${searchContent}),
        ${searchContent}
      )
      ON CONFLICT (article_id) DO UPDATE SET
        fts_vector = to_tsvector('english', ${searchContent}),
        content = ${searchContent},
        processed_at = now()
    `;

    // Step 2: Vector Embedding (mock — deterministic hash-based)
    const embedding = generateMockEmbedding(title, body);
    const embeddingStr = `[${embedding.join(",")}]`;

    await sql`
      INSERT INTO enrichment.article_embeddings (article_id, embedding)
      VALUES (${articleId}, ${embeddingStr}::vector)
      ON CONFLICT (article_id) DO UPDATE SET
        embedding = ${embeddingStr}::vector,
        created_at = now()
    `;

    // Step 3: Update status + enqueue for graph + log — all in parallel
    await Promise.all([
      sql`
        UPDATE ingestion.articles
        SET processing_status = 'enriched'
        WHERE id = ${articleId}
      `,
      sql`SELECT pgmq.send('graph_processing'::text, ${sql.json({ articleId })}::jsonb)`,
      notifyPipelineUpdate(sql, { stage: "enriched", articleId }),
      logPipelineEvent(sql, {
        service: "enrichment",
        eventType: "article_enriched",
        articleId,
        durationMs: Date.now() - startTime,
      }),
    ]);

    // Delete processed message
    await sql`SELECT pgmq.delete('article_processing'::text, ${msgId}::bigint)`;
  }

  async function poll(): Promise<void> {
    if (!running) return;

    let hadMessages = false;

    try {
      // Read a batch from pgmq
      const rows = await sql`
        SELECT msg_id, message
        FROM pgmq.read('article_processing'::text, ${VISIBILITY_TIMEOUT_S}::integer, ${BATCH_SIZE})
      `;

      if (rows.length === 0) {
        // Queue empty — short back-off
        timeoutId = setTimeout(() => void poll(), IDLE_POLL_MS);
        return;
      }

      hadMessages = rows.length === BATCH_SIZE;

      log.info({ batchSize: rows.length }, "Processing enrichment batch");

      // Process sequentially to avoid GIN/IVFFlat index write contention.
      // Parallel inserts into heavily-indexed tables (103MB trigram GIN,
      // 162MB IVFFlat) cause 500x slowdowns from lock contention.
      let failed = 0;
      for (const row of rows) {
        if (!running) break;
        try {
          const msgId = row.msg_id as number;
          const { articleId } = row.message as ArticleProcessingMessage;
          await enrichOne(articleId, msgId);
        } catch (err) {
          failed++;
          log.error({ err }, "Failed to enrich article in batch");
        }
      }
      if (failed > 0) {
        log.warn({ failed, total: rows.length }, "Some enrichments failed in batch");
      }
    } catch (err) {
      log.error({ err }, "Enrichment worker error");
      await logPipelineEvent(sql, {
        service: "enrichment",
        eventType: "error",
        success: false,
        metadata: { error: String(err) },
      }).catch(() => {});
    }

    if (running) {
      if (hadMessages) {
        // Batch was full — more messages likely waiting, poll immediately
        void poll();
      } else {
        timeoutId = setTimeout(() => void poll(), IDLE_POLL_MS);
      }
    }
  }

  return {
    start() {
      running = true;
      log.info(`Enrichment worker started — batch=${BATCH_SIZE}, polling pgmq 'article_processing'`);
      void poll();
    },
    stop() {
      running = false;
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      log.info("Enrichment worker stopped");
    },
  };
}
