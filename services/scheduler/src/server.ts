import Fastify from "fastify";
import cors from "@fastify/cors";
import { createDb, getDbConfigFromEnv } from "@pgverse/shared";
import { registerJobs } from "./jobs/register-jobs.js";

const port = Number(process.env["PORT"] ?? 3004);
const host = process.env["HOST"] ?? "0.0.0.0";

async function main(): Promise<void> {
  const app = Fastify({ logger: true });
  const sql = createDb(getDbConfigFromEnv());

  await app.register(cors, { origin: true });

  // Register pg_cron jobs on startup
  await registerJobs(sql, app.log);

  // GET /api/jobs — list all cron jobs
  app.get("/api/jobs", async (_request, reply) => {
    const jobs = await sql`
      SELECT jobid, schedule, command, nodename, active, jobname
      FROM cron.job
      ORDER BY jobname
    `;
    return reply.send({ data: jobs });
  });

  // POST /api/jobs/:name/run — manually trigger a job
  app.post<{ Params: { name: string } }>("/api/jobs/:name/run", async (request, reply) => {
    const { name } = request.params;
    const job = await sql`
        SELECT jobid, command FROM cron.job WHERE jobname = ${name}
      `;
    if (job.length === 0) {
      return reply.status(404).send({ error: "Job not found" });
    }
    // Execute the job command directly
    await sql.unsafe(job[0]!.command as string);
    return reply.send({ status: "executed", job: name });
  });

  // POST /api/sources/:id/fetch — manually trigger a fetch
  app.post<{ Params: { id: string } }>("/api/sources/:id/fetch", async (request, reply) => {
    const { id } = request.params;
    const source = await sql`
        SELECT id, config FROM ingestion.sources WHERE id = ${id}
      `;
    if (source.length === 0) {
      return reply.status(404).send({ error: "Source not found" });
    }
    await sql`
        SELECT pgmq.send('fetch_requests'::text, ${sql.json({
          sourceId: id,
          config: source[0]!.config,
        })}::jsonb)
      `;
    return reply.send({ status: "queued", sourceId: id });
  });

  // Health check
  app.get("/health", async () => ({
    status: "healthy",
    service: "scheduler",
  }));

  app.addHook("onClose", async () => {
    await sql.end();
  });

  await app.listen({ port, host });
}

main().catch((err) => {
  console.error("Failed to start scheduler service:", err);
  process.exit(1);
});
