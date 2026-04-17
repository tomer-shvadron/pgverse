import type postgres from "postgres";
import type { FastifyBaseLogger } from "fastify";

/**
 * Register pg_cron jobs on service startup.
 *
 * pg_cron runs INSIDE PostgreSQL — the scheduler service just
 * ensures the right jobs are registered. If the service restarts,
 * jobs persist in `cron.job` (pg_cron is durable).
 *
 * Note: The actual fetch schedule SQL is already in 06-cron-jobs.sql
 * (run at DB init). This function is here for dynamic re-registration
 * if sources change at runtime.
 */
export async function registerJobs(
  sql: postgres.Sql,
  log: FastifyBaseLogger,
): Promise<void> {
  log.info("Checking pg_cron job registrations...");

  // Verify cron extension is available
  const cronCheck = await sql`
    SELECT count(*) AS cnt FROM pg_extension WHERE extname = 'pg_cron'
  `;

  if (Number(cronCheck[0]?.cnt) === 0) {
    log.warn("pg_cron extension not available — skipping job registration");
    return;
  }

  // List current jobs
  const currentJobs = await sql`SELECT jobname FROM cron.job`;
  const jobNames = new Set(currentJobs.map((j) => j.jobname as string));

  log.info(
    { registeredJobs: [...jobNames] },
    "Current pg_cron jobs",
  );

  // Register fetch jobs for any enabled sources that don't have one
  const sources = await sql`
    SELECT id, config, fetch_interval_minutes
    FROM ingestion.sources
    WHERE enabled = true
  `;

  for (const source of sources) {
    const jobName = `fetch_${source.id}`;
    if (!jobNames.has(jobName)) {
      log.info({ jobName, intervalMin: source.fetch_interval_minutes }, "Registering new cron job");
      await sql`
        SELECT cron.schedule(
          ${jobName},
          ${"*/" + String(source.fetch_interval_minutes) + " * * * *"},
          ${"SELECT pgmq.send('fetch_requests', json_build_object('sourceId', '" + String(source.id) + "', 'config', (SELECT config FROM ingestion.sources WHERE id = '" + String(source.id) + "'))::jsonb)"}
        )
      `;
    }
  }

  log.info("pg_cron job registration complete");
}
