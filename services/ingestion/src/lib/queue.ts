import type postgres from "postgres";

/**
 * Thin wrapper around pgmq SQL functions.
 * pgmq stores queues in its own schema — we call the SQL functions directly.
 */

export interface QueueMessage<T> {
  msgId: number;
  readCount: number;
  enqueuedAt: Date;
  vt: Date; // visibility timeout expiry
  message: T;
}

/**
 * Read a single message from a pgmq queue with visibility timeout.
 * Returns null if the queue is empty.
 */
export async function readMessage<T>(
  sql: postgres.Sql,
  queueName: string,
  visibilityTimeoutSeconds: number = 30,
): Promise<QueueMessage<T> | null> {
  const rows = await sql`
    SELECT msg_id, read_ct, enqueued_at, vt, message
    FROM pgmq.read(${queueName}::text, ${visibilityTimeoutSeconds}::integer, 1)
  `;

  const row = rows[0];
  if (!row) return null;

  return {
    msgId: row.msg_id as number,
    readCount: row.read_ct as number,
    enqueuedAt: row.enqueued_at as Date,
    vt: row.vt as Date,
    message: row.message as T,
  };
}

/**
 * Send a message to a pgmq queue. Returns the message ID.
 */
export async function sendMessage<T extends Record<string, unknown>>(
  sql: postgres.Sql,
  queueName: string,
  message: T,
): Promise<number> {
  const rows = await sql`
    SELECT pgmq.send(${queueName}::text, ${sql.json(message as never)}::jsonb) AS msg_id
  `;
  return rows[0]!.msg_id as number;
}

/**
 * Delete a message from a pgmq queue (mark as successfully processed).
 */
export async function deleteMessage(sql: postgres.Sql, queueName: string, msgId: number): Promise<void> {
  await sql`SELECT pgmq.delete(${queueName}::text, ${msgId}::bigint)`;
}

/**
 * Archive a message (move to archive table instead of deleting).
 * Useful for dead-letter / debugging.
 */
export async function archiveMessage(sql: postgres.Sql, queueName: string, msgId: number): Promise<void> {
  await sql`SELECT pgmq.archive(${queueName}::text, ${msgId}::bigint)`;
}
