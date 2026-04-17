import type postgres from "postgres";
import type { FastifyBaseLogger } from "fastify";
import type { FetchRequestMessage } from "@pgverse/shared";
import { logPipelineEvent, notifyPipelineUpdate } from "@pgverse/shared";
import { getAdapter } from "../adapters/registry.js";
import {
  readMessage,
  deleteMessage,
  archiveMessage,
  sendMessage,
} from "../lib/queue.js";

const POLL_INTERVAL_MS = 1_000;
const VISIBILITY_TIMEOUT_S = 60;

interface FetchWorker {
  start(): void;
  stop(): void;
}

export function createFetchWorker(
  sql: postgres.Sql,
  log: FastifyBaseLogger,
): FetchWorker {
  let running = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  async function poll(): Promise<void> {
    if (!running) return;

    try {
      const msg = await readMessage<FetchRequestMessage>(
        sql,
        "fetch_requests",
        VISIBILITY_TIMEOUT_S,
      );

      if (!msg) {
        // Queue empty — wait before next poll
        timeoutId = setTimeout(() => void poll(), POLL_INTERVAL_MS);
        return;
      }

      const { sourceId, config } = msg.message;
      log.info({ sourceId }, "Processing fetch request");

      const adapter = getAdapter(sourceId);
      if (!adapter) {
        log.error({ sourceId }, "No adapter found for source — archiving message");
        await archiveMessage(sql, "fetch_requests", msg.msgId);
        timeoutId = setTimeout(() => void poll(), POLL_INTERVAL_MS);
        return;
      }

      const startTime = Date.now();

      // Fetch articles from external source
      const rawArticles = await adapter.fetch(config);
      log.info({ sourceId, count: rawArticles.length }, "Fetched articles from source");

      let newCount = 0;

      for (const article of rawArticles) {
        const articleStart = Date.now();

        // INSERT with deduplication
        const result = await sql`
          INSERT INTO ingestion.articles (
            external_id, source_id, raw_data,
            title, subtitle, body, author, url, image_url,
            tags, published_at
          ) VALUES (
            ${article.externalId},
            ${sourceId},
            ${sql.json(article.sourceSpecific as never)},
            ${article.title},
            ${article.subtitle},
            ${article.content},
            ${article.author},
            ${article.url},
            ${article.imageUrl},
            ${sql.array(article.tags)},
            ${article.publishedAt}
          )
          ON CONFLICT (external_id, source_id) DO NOTHING
          RETURNING id
        `;

        if (result.length > 0) {
          const articleId = result[0]!.id as string;
          newCount++;

          // Enqueue for enrichment
          await sendMessage(sql, "article_processing", { articleId });

          // Log pipeline event
          await logPipelineEvent(sql, {
            service: "ingestion",
            eventType: "article_ingested",
            articleId,
            durationMs: Date.now() - articleStart,
            metadata: { sourceId, externalId: article.externalId },
          });

          // Broadcast for dashboard
          await notifyPipelineUpdate(sql, { stage: "ingested", articleId });
        }
      }

      // Update source stats
      await sql`
        UPDATE ingestion.sources
        SET last_fetch_at = now(), last_fetch_count = ${rawArticles.length}
        WHERE id = ${sourceId}
      `;

      // Log fetch completion
      await logPipelineEvent(sql, {
        service: "ingestion",
        eventType: "fetch_completed",
        durationMs: Date.now() - startTime,
        metadata: {
          sourceId,
          totalFetched: rawArticles.length,
          newArticles: newCount,
        },
      });

      // Delete processed message
      await deleteMessage(sql, "fetch_requests", msg.msgId);
      log.info(
        { sourceId, fetched: rawArticles.length, new: newCount },
        "Fetch request completed",
      );
    } catch (err) {
      log.error({ err }, "Fetch worker error");

      await logPipelineEvent(sql, {
        service: "ingestion",
        eventType: "fetch_failed",
        success: false,
        metadata: { error: String(err) },
      }).catch(() => {
        // Ignore logging errors
      });
    }

    // Schedule next poll
    if (running) {
      timeoutId = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    }
  }

  return {
    start() {
      running = true;
      log.info("Fetch worker started — polling pgmq 'fetch_requests'");
      void poll();
    },
    stop() {
      running = false;
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      log.info("Fetch worker stopped");
    },
  };
}
