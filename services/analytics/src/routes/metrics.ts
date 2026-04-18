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

  // GET /api/metrics/audit — Database activity + pgaudit config
  app.get("/metrics/audit", async (_request, reply) => {
    const [activity, settings] = await Promise.all([
      app.sql`
        SELECT
          pid, usename, datname, application_name,
          client_addr::text, state, wait_event_type, wait_event,
          query, query_start, state_change,
          EXTRACT(EPOCH FROM (now() - query_start))::numeric(10,2) AS duration_sec
        FROM pg_stat_activity
        WHERE datname = current_database()
          AND pid != pg_backend_pid()
        ORDER BY query_start DESC NULLS LAST
        LIMIT 50
      `,
      app.sql`
        SELECT name, setting, short_desc
        FROM pg_settings
        WHERE name LIKE 'pgaudit%' OR name LIKE 'auto_explain%' OR name = 'log_statement'
        ORDER BY name
      `,
    ]);

    return reply.send({ activity, settings });
  });

  // GET /api/metrics/extensions — Installed PG extensions
  app.get("/metrics/extensions", async (_request, reply) => {
    const rows = await app.sql`
      SELECT
        extname AS name,
        extversion AS version,
        n.nspname AS schema
      FROM pg_extension e
      JOIN pg_namespace n ON e.extnamespace = n.oid
      ORDER BY extname
    `;
    return reply.send({ data: rows });
  });

  // GET /api/metrics/database — Database-level stats
  app.get("/metrics/database", async (_request, reply) => {
    const [dbStats, tableStats] = await Promise.all([
      app.sql`
        SELECT
          pg_database_size(current_database()) AS db_size_bytes,
          numbackends,
          xact_commit,
          xact_rollback,
          blks_read,
          blks_hit,
          tup_returned,
          tup_fetched,
          tup_inserted,
          tup_updated,
          tup_deleted,
          conflicts,
          deadlocks
        FROM pg_stat_database
        WHERE datname = current_database()
      `,
      app.sql`
        SELECT
          schemaname || '.' || relname AS table_name,
          n_live_tup AS live_rows,
          n_dead_tup AS dead_rows,
          pg_total_relation_size(quote_ident(schemaname) || '.' || quote_ident(relname)) AS total_size_bytes,
          last_vacuum,
          last_autovacuum,
          last_analyze
        FROM pg_stat_user_tables
        WHERE schemaname NOT IN ('ag_catalog', 'article_graph')
        ORDER BY pg_total_relation_size(quote_ident(schemaname) || '.' || quote_ident(relname)) DESC
        LIMIT 20
      `,
    ]);

    return reply.send({
      database: dbStats[0] ?? null,
      tables: tableStats,
    });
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

  // ═══════════════════════════════════════════════════════════════════
  // Observability views — backed by analytics.* views
  // ═══════════════════════════════════════════════════════════════════

  // GET /api/metrics/observability/e2e-latency — Per-article pipeline timing
  app.get<{
    Querystring: { limit?: string };
  }>("/metrics/observability/e2e-latency", async (request, reply) => {
    const limit = Math.min(Number(request.query.limit ?? "50"), 200);
    const rows = await app.sql.unsafe(`
      SELECT
        article_id, source_id, ingested_at,
        ingested_time, enriched_time, graphed_time,
        ingest_to_enrich_ms, enrich_to_graph_ms, total_pipeline_ms,
        ingest_processing_ms, enrich_processing_ms, graph_processing_ms
      FROM analytics.pipeline_e2e_latency
      WHERE total_pipeline_ms IS NOT NULL
      ORDER BY ingested_at DESC
      LIMIT ${limit}
    `);
    return reply.send({ data: rows });
  });

  // GET /api/metrics/observability/queue-ages — Queue backlog analysis
  app.get("/metrics/observability/queue-ages", async (_request, reply) => {
    const rows = await app.sql`
      SELECT * FROM analytics.queue_message_ages
    `;
    return reply.send({ data: rows });
  });

  // GET /api/metrics/observability/source-performance — Per-source fetch stats
  app.get("/metrics/observability/source-performance", async (_request, reply) => {
    const rows = await app.sql`
      SELECT * FROM analytics.source_fetch_performance
    `;
    return reply.send({ data: rows });
  });

  // GET /api/metrics/observability/event-latency — Per event-type latency percentiles
  app.get("/metrics/observability/event-latency", async (_request, reply) => {
    const rows = await app.sql`
      SELECT * FROM analytics.event_type_latency
    `;
    return reply.send({ data: rows });
  });

  // GET /api/metrics/observability/throughput — Stage throughput (articles/min)
  app.get("/metrics/observability/throughput", async (_request, reply) => {
    const rows = await app.sql`
      SELECT * FROM analytics.stage_throughput
    `;
    return reply.send({ data: rows });
  });

  // GET /api/metrics/observability/errors — Error summary
  app.get("/metrics/observability/errors", async (_request, reply) => {
    const rows = await app.sql`
      SELECT * FROM analytics.error_summary
    `;
    return reply.send({ data: rows });
  });

  // GET /api/metrics/observability/resources — PG resource snapshot
  app.get("/metrics/observability/resources", async (_request, reply) => {
    const rows = await app.sql`
      SELECT * FROM analytics.pg_resource_snapshot
    `;
    const raw = rows[0] ?? {};
    // Convert string numbers to actual numbers
    const data = Object.fromEntries(
      Object.entries(raw).map(([k, v]) => [k, typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v]),
    );
    return reply.send({ data });
  });
}
