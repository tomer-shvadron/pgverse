import Fastify from "fastify";
import cors from "@fastify/cors";
import { createDb, getDbConfigFromEnv } from "@pgverse/shared";
import { createGraphWorker } from "./workers/graph-worker.js";
import { graphRoutes } from "./routes/graph.js";

const port = Number(process.env["PORT"] ?? 3003);
const host = process.env["HOST"] ?? "0.0.0.0";

async function main(): Promise<void> {
  const app = Fastify({ logger: true });
  const sql = createDb(getDbConfigFromEnv());

  await app.register(cors, { origin: true });

  app.decorate("sql", sql);

  // Register routes
  await app.register(graphRoutes, { prefix: "/api" });

  // Health check
  app.get("/health", async () => ({ status: "healthy", service: "graph" }));

  // Start graph worker (background pgmq consumer)
  const worker = createGraphWorker(sql, app.log);
  worker.start();

  app.addHook("onClose", async () => {
    worker.stop();
    await sql.end();
  });

  await app.listen({ port, host });
}

main().catch((err) => {
  console.error("Failed to start graph service:", err);
  process.exit(1);
});
