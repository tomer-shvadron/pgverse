import type postgres from "postgres";
import type { FastifyBaseLogger } from "fastify";
import type { ArticleProcessingMessage } from "@pgverse/shared";
import { logPipelineEvent, notifyPipelineUpdate } from "@pgverse/shared";
import { generateMockEmbedding } from "./mock-embedding.js";

const POLL_INTERVAL_MS = 1_000;
const VISIBILITY_TIMEOUT_S = 30;

interface EnrichmentWorker {
  start(): void;
  stop(): void;
}

export function createEnrichmentWorker(sql: postgres.Sql, log: FastifyBaseLogger): EnrichmentWorker {
  let running = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  async function poll(): Promise<void> {
    if (!running) return;

    try {
      // Read from pgmq
      const rows = await sql`
        SELECT msg_id, message
        FROM pgmq.read('article_processing'::text, ${VISIBILITY_TIMEOUT_S}::integer, 1)
      `;

      const row = rows[0];
      if (!row) {
        timeoutId = setTimeout(() => void poll(), POLL_INTERVAL_MS);
        return;
      }

      const msgId = row.msg_id as number;
      const { articleId } = row.message as ArticleProcessingMessage;
      const startTime = Date.now();

      log.info({ articleId }, "Enriching article");

      // Fetch article
      const articles = await sql`
        SELECT id, title, body FROM ingestion.articles WHERE id = ${articleId}
      `;
      const article = articles[0];

      if (!article) {
        log.warn({ articleId }, "Article not found — archiving message");
        await sql`SELECT pgmq.archive('article_processing'::text, ${msgId}::bigint)`;
        timeoutId = setTimeout(() => void poll(), POLL_INTERVAL_MS);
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

      // Step 3: Update status
      await sql`
        UPDATE ingestion.articles
        SET processing_status = 'enriched'
        WHERE id = ${articleId}
      `;

      // Step 4: Enqueue for graph processing
      await sql`SELECT pgmq.send('graph_processing'::text, ${sql.json({ articleId })}::jsonb)`;

      // Step 5: Broadcast for dashboard
      await notifyPipelineUpdate(sql, { stage: "enriched", articleId });

      // Step 6: Log pipeline event
      await logPipelineEvent(sql, {
        service: "enrichment",
        eventType: "article_enriched",
        articleId,
        durationMs: Date.now() - startTime,
      });

      // Delete processed message
      await sql`SELECT pgmq.delete('article_processing'::text, ${msgId}::bigint)`;

      log.info({ articleId, durationMs: Date.now() - startTime }, "Article enriched successfully");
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
      timeoutId = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    }
  }

  return {
    start() {
      running = true;
      log.info("Enrichment worker started — polling pgmq 'article_processing'");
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
