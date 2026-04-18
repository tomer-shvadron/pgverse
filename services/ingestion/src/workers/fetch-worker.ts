import type postgres from "postgres";
import type { FastifyBaseLogger } from "fastify";
import type { FetchRequestMessage } from "@pgverse/shared";
import { logPipelineEvent, notifyPipelineUpdate } from "@pgverse/shared";
import { getAdapter } from "../adapters/registry.js";
import { deleteMessage, sendMessage } from "../lib/queue.js";

const IDLE_POLL_MS = 500;
const BATCH_SIZE = 5;
const VISIBILITY_TIMEOUT_S = 60;
/** Archive (dead-letter) messages after this many failed reads */
const MAX_READ_COUNT = 5;

interface FetchWorker {
  start(): void;
  stop(): void;
}

export function createFetchWorker(sql: postgres.Sql, log: FastifyBaseLogger): FetchWorker {
  let running = false;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  async function processOne(
    msgId: number,
    readCount: number,
    message: FetchRequestMessage,
  ): Promise<void> {
    const { sourceId, config } = message;

    // Dead-letter: archive messages that have been retried too many times
    if (readCount > MAX_READ_COUNT) {
      log.warn({ sourceId, readCount, msgId }, "Message exceeded max retries — archiving to dead letter");
      await sql`SELECT pgmq.archive('fetch_requests'::text, ${msgId}::bigint)`;
      await logPipelineEvent(sql, {
        service: "ingestion",
        eventType: "fetch_dead_lettered",
        success: false,
        metadata: { sourceId, readCount, reason: "max retries exceeded" },
      });
      return;
    }

    const adapter = getAdapter(sourceId);
    if (!adapter) {
      log.error({ sourceId }, "No adapter found for source — archiving message");
      await sql`SELECT pgmq.archive('fetch_requests'::text, ${msgId}::bigint)`;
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

        // Enqueue + log + notify in parallel
        await Promise.all([
          sendMessage(sql, "article_processing", { articleId }),
          logPipelineEvent(sql, {
            service: "ingestion",
            eventType: "article_ingested",
            articleId,
            durationMs: Date.now() - articleStart,
            metadata: { sourceId, externalId: article.externalId },
          }),
          notifyPipelineUpdate(sql, { stage: "ingested", articleId }),
        ]);
      }
    }

    // Update source stats + log completion in parallel
    await Promise.all([
      sql`
        UPDATE ingestion.sources
        SET last_fetch_at = now(), last_fetch_count = ${rawArticles.length}
        WHERE id = ${sourceId}
      `,
      logPipelineEvent(sql, {
        service: "ingestion",
        eventType: "fetch_completed",
        durationMs: Date.now() - startTime,
        metadata: {
          sourceId,
          totalFetched: rawArticles.length,
          newArticles: newCount,
        },
      }),
    ]);

    // Delete processed message
    await deleteMessage(sql, "fetch_requests", msgId);
    log.info({ sourceId, fetched: rawArticles.length, new: newCount }, "Fetch request completed");
  }

  async function poll(): Promise<void> {
    if (!running) return;

    let hadMessages = false;

    try {
      // Read a batch from pgmq (includes read_ct for dead-letter detection)
      const rows = await sql`
        SELECT msg_id, read_ct, message
        FROM pgmq.read('fetch_requests'::text, ${VISIBILITY_TIMEOUT_S}::integer, ${BATCH_SIZE})
      `;

      if (rows.length === 0) {
        timeoutId = setTimeout(() => void poll(), IDLE_POLL_MS);
        return;
      }

      hadMessages = rows.length === BATCH_SIZE;

      // Process fetch requests sequentially (each one makes external HTTP calls,
      // running them in parallel would overwhelm external APIs)
      for (const row of rows) {
        if (!running) break;
        const msgId = row.msg_id as number;
        const readCount = (row.read_ct as number) ?? 0;
        const message = row.message as FetchRequestMessage;

        try {
          await processOne(msgId, readCount, message);
        } catch (err) {
          log.error({ err, sourceId: message.sourceId }, "Fetch worker error for source");
          await logPipelineEvent(sql, {
            service: "ingestion",
            eventType: "fetch_failed",
            success: false,
            metadata: { error: String(err), sourceId: message.sourceId },
          }).catch(() => {});
        }
      }
    } catch (err) {
      log.error({ err }, "Fetch worker poll error");
    }

    // Schedule next poll
    if (running) {
      if (hadMessages) {
        // More messages likely available, poll immediately
        void poll();
      } else {
        timeoutId = setTimeout(() => void poll(), IDLE_POLL_MS);
      }
    }
  }

  return {
    start() {
      running = true;
      log.info(`Fetch worker started — batch=${BATCH_SIZE}, max_retries=${MAX_READ_COUNT}`);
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
