import type { FastifyInstance } from "fastify";
import type postgres from "postgres";
import type { WebSocket } from "ws";

/**
 * WebSocket bridge: LISTEN/NOTIFY → WebSocket broadcast.
 *
 * Uses a direct PG connection (not PgBouncer) since LISTEN/NOTIFY
 * requires a persistent session. All connected dashboard clients
 * receive real-time pipeline events.
 */
export function setupWebSocketBridge(
  app: FastifyInstance,
  directSql: postgres.Sql,
): void {
  const clients = new Set<WebSocket>();

  // WebSocket endpoint
  app.get("/ws", { websocket: true }, (socket) => {
    clients.add(socket);
    app.log.info(
      { clientCount: clients.size },
      "Dashboard WebSocket client connected",
    );

    socket.on("close", () => {
      clients.delete(socket);
      app.log.info(
        { clientCount: clients.size },
        "Dashboard WebSocket client disconnected",
      );
    });
  });

  // Subscribe to pipeline_update NOTIFY channel
  directSql
    .listen("pipeline_update", (payload) => {
      const message = JSON.stringify({
        channel: "pipeline_update",
        payload: JSON.parse(payload),
        timestamp: new Date().toISOString(),
      });

      for (const client of clients) {
        if (client.readyState === 1) {
          // WebSocket.OPEN
          client.send(message);
        }
      }
    })
    .then(() => {
      app.log.info("WebSocket bridge: LISTEN 'pipeline_update' active");
    })
    .catch((err) => {
      app.log.error({ err }, "Failed to LISTEN on pipeline_update");
    });
}
