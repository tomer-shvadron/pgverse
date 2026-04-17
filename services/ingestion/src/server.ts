import Fastify from "fastify";
import cors from "@fastify/cors";
import { createDb, getDbConfigFromEnv } from "@pgverse/shared";
import { articleRoutes } from "./routes/articles.js";
import { createFetchWorker } from "./workers/fetch-worker.js";

const port = Number(process.env["PORT"] ?? 3001);
const host = process.env["HOST"] ?? "0.0.0.0";

async function main(): Promise<void> {
  const app = Fastify({ logger: true });
  const sql = createDb(getDbConfigFromEnv());

  await app.register(cors, { origin: true });

  // Decorate Fastify with DB connection
  app.decorate("sql", sql);

  // Register routes
  await app.register(articleRoutes, { prefix: "/api" });

  // Health check
  app.get("/health", async () => ({ status: "healthy", service: "ingestion" }));

  // Start the fetch worker (background pgmq consumer)
  const worker = createFetchWorker(sql, app.log);
  worker.start();

  // Graceful shutdown
  app.addHook("onClose", async () => {
    worker.stop();
    await sql.end();
  });

  await app.listen({ port, host });
}

main().catch((err) => {
  console.error("Failed to start ingestion service:", err);
  process.exit(1);
});
