import type { FastifyInstance } from "fastify";
import type postgres from "postgres";

declare module "fastify" {
  interface FastifyInstance {
    sql: postgres.Sql;
  }
}

export async function metricsRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/metrics/pipeline — TimescaleDB continuous aggregate
  app.get<{
    Querystring: { range?: string };
  }>("/metrics/pipeline", async (request, reply) => {
    const range = request.query.range ?? "1h";
    const intervalMap: Record<string, string> = {
      "1h": "1 hour",
      "6h": "6 hours",
      "24h": "24 hours",
      "7d": "7 days",
    };
    const interval = intervalMap[range] ?? "1 hour";

    const rows = await app.sql.unsafe(`
      SELECT bucket, service, event_type, event_count, avg_duration_ms, error_count
      FROM analytics.pipeline_throughput
      WHERE bucket >= now() - interval '${interval}'
      ORDER BY bucket DESC
    `);

    return reply.send({ data: rows, range });
  });

  // GET /api/metrics/pipeline/latency — Percentile latencies
  app.get<{
    Querystring: { range?: string };
  }>("/metrics/pipeline/latency", async (request, reply) => {
    const range = request.query.range ?? "24h";
    const intervalMap: Record<string, string> = {
      "1h": "1 hour",
      "6h": "6 hours",
      "24h": "24 hours",
      "7d": "7 days",
    };
    const interval = intervalMap[range] ?? "24 hours";

    const rows = await app.sql.unsafe(`
      SELECT
        service,
        percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS p50,
        percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95,
        percentile_cont(0.99) WITHIN GROUP (ORDER BY duration_ms) AS p99,
        count(*) AS total_events
      FROM analytics.pipeline_events
      WHERE time >= now() - interval '${interval}'
        AND duration_ms IS NOT NULL
      GROUP BY service
    `);

    return reply.send({ data: rows, range });
  });

  // GET /api/metrics/sources — Per-source ingestion stats
  app.get("/metrics/sources", async (_request, reply) => {
    const rows = await app.sql`
      SELECT
        s.id, s.name, s.source_type, s.enabled, s.last_fetch_at, s.last_fetch_count,
        COUNT(a.id) AS total_articles,
        COUNT(a.id) FILTER (WHERE a.ingested_at > now() - interval '1 hour') AS articles_last_hour
      FROM ingestion.sources s
      LEFT JOIN ingestion.articles a ON a.source_id = s.id
      GROUP BY s.id
      ORDER BY s.name
    `;
    return reply.send({ data: rows });
  });

  // GET /api/metrics/queries — pg_stat_statements top queries
  app.get("/metrics/queries", async (_request, reply) => {
    const rows = await app.sql`
      SELECT
        query,
        calls,
        mean_exec_time,
        total_exec_time,
        rows,
        shared_blks_hit,
        shared_blks_read
      FROM pg_stat_statements
      WHERE query NOT LIKE '%pg_stat_statements%'
      ORDER BY mean_exec_time DESC
      LIMIT 20
    `;
    return reply.send({ data: rows });
  });

  // GET /api/metrics/queue — pgmq queue depths
  app.get("/metrics/queue", async (_request, reply) => {
    const queues = ["fetch_requests", "article_processing", "graph_processing"];
    const stats = [];

    for (const queueName of queues) {
      const depth = await app.sql`
        SELECT count(*) AS depth FROM pgmq.${app.sql(`q_${queueName}`)}
      `.catch(() => [{ depth: 0 }]);

      const archived = await app.sql`
        SELECT count(*) AS archived FROM pgmq.${app.sql(`a_${queueName}`)}
      `.catch(() => [{ archived: 0 }]);

      stats.push({
        queue: queueName,
        depth: Number(depth[0]?.depth ?? 0),
        archived: Number(archived[0]?.archived ?? 0),
      });
    }

    return reply.send({ data: stats });
  });
}
