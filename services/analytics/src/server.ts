import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { createDb, getDbConfigFromEnv } from "@pgverse/shared";
import { metricsRoutes } from "./routes/metrics.js";
import { setupWebSocketBridge } from "./ws-bridge.js";

const port = Number(process.env["PORT"] ?? 3005);
const host = process.env["HOST"] ?? "0.0.0.0";

async function main(): Promise<void> {
  const app = Fastify({ logger: true });

  await app.register(cors, { origin: true });

  // DB connection through PgBouncer (for normal queries)
  const sql = createDb(getDbConfigFromEnv());

  // Direct PG connection for LISTEN/NOTIFY (PgBouncer doesn't support it in transaction mode)
  // In Docker: DB_DIRECT_HOST=postgres, DB_DIRECT_PORT=5432 (container-to-container)
  // Locally: falls back to localhost:5433 (Docker-mapped PG port)
  const directSql = createDb({
    host: process.env["DB_DIRECT_HOST"] ?? process.env["DB_HOST"] ?? "localhost",
    port: Number(process.env["DB_DIRECT_PORT"] ?? "5433"),
    database: process.env["DB_NAME"] ?? "pgverse",
    username: process.env["DB_USER"] ?? "pgverse",
    password: process.env["DB_PASSWORD"] ?? "pgverse",
    maxConnections: 2, // Only need a couple for LISTEN
  });

  app.decorate("sql", sql);

  // Register WebSocket support
  await app.register(websocket);

  // Register REST routes
  await app.register(metricsRoutes, { prefix: "/api" });

  // Setup WebSocket bridge for LISTEN/NOTIFY
  setupWebSocketBridge(app, directSql);

  // Health check
  app.get("/health", async () => ({
    status: "healthy",
    service: "analytics",
  }));

  app.addHook("onClose", async () => {
    await sql.end();
    await directSql.end();
  });

  await app.listen({ port, host });
}

main().catch((err) => {
  console.error("Failed to start analytics service:", err);
  process.exit(1);
});
