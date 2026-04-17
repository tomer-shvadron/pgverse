import type postgres from "postgres";
import type { EventType, ServiceName } from "./types.js";

export interface LogEventParams {
  service: ServiceName;
  eventType: EventType;
  articleId?: string | null;
  durationMs?: number | null;
  success?: boolean;
  metadata?: Record<string, unknown> | null;
}

/**
 * Log a pipeline event to the analytics.pipeline_events hypertable.
 * Every service calls this to record its activity for observability.
 */
export async function logPipelineEvent(
  sql: postgres.Sql,
  params: LogEventParams,
): Promise<void> {
  const {
    service,
    eventType,
    articleId = null,
    durationMs = null,
    success = true,
    metadata = null,
  } = params;

  await sql`
    INSERT INTO analytics.pipeline_events (time, service, event_type, article_id, duration_ms, success, metadata)
    VALUES (now(), ${service}, ${eventType}, ${articleId}, ${durationMs}, ${success}, ${metadata ? sql.json(metadata as never) : null})
  `;
}

/**
 * Send a NOTIFY for real-time dashboard updates.
 * Broadcast channel — all connected dashboard WebSocket clients receive this.
 */
export async function notifyPipelineUpdate(
  sql: postgres.Sql,
  payload: { stage: string; articleId: string },
): Promise<void> {
  await sql`SELECT pg_notify('pipeline_update', ${JSON.stringify(payload)})`;
}
