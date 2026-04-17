import Fastify from "fastify";
import cors from "@fastify/cors";
import { createDb, getDbConfigFromEnv } from "@pgverse/shared";
import { createEnrichmentWorker } from "./workers/enrichment-worker.js";

const port = Number(process.env["PORT"] ?? 3002);
const host = process.env["HOST"] ?? "0.0.0.0";

async function main(): Promise<void> {
  const app = Fastify({ logger: true });
  const sql = createDb(getDbConfigFromEnv());

  await app.register(cors, { origin: true });

  // Health check
  app.get("/health", async () => ({
    status: "healthy",
    service: "enrichment",
  }));

  // Start enrichment worker (background pgmq consumer)
  const worker = createEnrichmentWorker(sql, app.log);
  worker.start();

  app.addHook("onClose", async () => {
    worker.stop();
    await sql.end();
  });

  await app.listen({ port, host });
}

main().catch((err) => {
  console.error("Failed to start enrichment service:", err);
  process.exit(1);
});
