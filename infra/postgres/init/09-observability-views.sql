-- pgverse: PostgreSQL-based observability views
-- Pure SQL views for system bottleneck analysis — no external dependencies

-- ══════════════════════════════════════════════════════════════════════
-- 1. End-to-end pipeline latency per article
--    Tracks time from first ingest event to final graph event
-- ══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW analytics.pipeline_e2e_latency AS
SELECT
  a.id AS article_id,
  a.source_id,
  a.ingested_at,
  ingest_evt.time AS ingested_time,
  enrich_evt.time AS enriched_time,
  graph_evt.time AS graphed_time,
  EXTRACT(EPOCH FROM (enrich_evt.time - ingest_evt.time)) * 1000 AS ingest_to_enrich_ms,
  EXTRACT(EPOCH FROM (graph_evt.time - enrich_evt.time)) * 1000 AS enrich_to_graph_ms,
  EXTRACT(EPOCH FROM (graph_evt.time - ingest_evt.time)) * 1000 AS total_pipeline_ms,
  ingest_evt.duration_ms AS ingest_processing_ms,
  enrich_evt.duration_ms AS enrich_processing_ms,
  graph_evt.duration_ms AS graph_processing_ms
FROM ingestion.articles a
LEFT JOIN LATERAL (
  SELECT time, duration_ms FROM analytics.pipeline_events
  WHERE article_id = a.id AND event_type = 'article_ingested'
  ORDER BY time LIMIT 1
) ingest_evt ON true
LEFT JOIN LATERAL (
  SELECT time, duration_ms FROM analytics.pipeline_events
  WHERE article_id = a.id AND event_type = 'article_enriched'
  ORDER BY time LIMIT 1
) enrich_evt ON true
LEFT JOIN LATERAL (
  SELECT time, duration_ms FROM analytics.pipeline_events
  WHERE article_id = a.id AND event_type = 'article_graphed'
  ORDER BY time LIMIT 1
) graph_evt ON true;

-- ══════════════════════════════════════════════════════════════════════
-- 2. Queue message age analysis
--    Shows how long messages sit in each queue before being processed
-- ══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW analytics.queue_message_ages AS
SELECT
  'fetch_requests' AS queue_name,
  count(*) AS pending_messages,
  round(EXTRACT(EPOCH FROM (now() - min(enqueued_at)))::numeric, 1) AS oldest_msg_age_sec,
  round(EXTRACT(EPOCH FROM (now() - max(enqueued_at)))::numeric, 1) AS newest_msg_age_sec,
  round(avg(EXTRACT(EPOCH FROM (now() - enqueued_at)))::numeric, 1) AS avg_msg_age_sec,
  round(percentile_cont(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (now() - enqueued_at))::numeric)::numeric, 1) AS p95_msg_age_sec,
  max(read_ct) AS max_read_count
FROM pgmq.q_fetch_requests
UNION ALL
SELECT
  'article_processing',
  count(*),
  round(EXTRACT(EPOCH FROM (now() - min(enqueued_at)))::numeric, 1),
  round(EXTRACT(EPOCH FROM (now() - max(enqueued_at)))::numeric, 1),
  round(avg(EXTRACT(EPOCH FROM (now() - enqueued_at)))::numeric, 1),
  round(percentile_cont(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (now() - enqueued_at))::numeric)::numeric, 1),
  max(read_ct)
FROM pgmq.q_article_processing
UNION ALL
SELECT
  'graph_processing',
  count(*),
  round(EXTRACT(EPOCH FROM (now() - min(enqueued_at)))::numeric, 1),
  round(EXTRACT(EPOCH FROM (now() - max(enqueued_at)))::numeric, 1),
  round(avg(EXTRACT(EPOCH FROM (now() - enqueued_at)))::numeric, 1),
  round(percentile_cont(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (now() - enqueued_at))::numeric)::numeric, 1),
  max(read_ct)
FROM pgmq.q_graph_processing;

-- ══════════════════════════════════════════════════════════════════════
-- 3. Source fetch performance
--    Aggregates fetch_completed events to show per-source performance
-- ══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW analytics.source_fetch_performance AS
SELECT
  metadata->>'sourceId' AS source_id,
  count(*) AS total_fetches,
  count(*) FILTER (WHERE success) AS successful_fetches,
  count(*) FILTER (WHERE NOT success) AS failed_fetches,
  round(avg(duration_ms)::numeric, 1) AS avg_fetch_ms,
  round(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms)::numeric, 1) AS p95_fetch_ms,
  round(max(duration_ms)::numeric, 1) AS max_fetch_ms,
  round(avg((metadata->>'totalFetched')::numeric), 1) AS avg_articles_per_fetch,
  round(avg((metadata->>'newArticles')::numeric), 1) AS avg_new_per_fetch,
  CASE
    WHEN sum((metadata->>'totalFetched')::numeric) > 0
    THEN round(
      (1.0 - sum((metadata->>'newArticles')::numeric) / sum((metadata->>'totalFetched')::numeric)) * 100,
      1
    )
    ELSE 0
  END AS dedup_rate_pct,
  max(time) AS last_fetch_at
FROM analytics.pipeline_events
WHERE event_type = 'fetch_completed'
  AND time > now() - interval '1 hour'
GROUP BY metadata->>'sourceId';

-- ══════════════════════════════════════════════════════════════════════
-- 4. Per event-type latency percentiles
-- ══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW analytics.event_type_latency AS
SELECT
  service,
  event_type,
  count(*) AS total_events,
  round(avg(duration_ms)::numeric, 1) AS avg_ms,
  round(percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms)::numeric, 1) AS p50_ms,
  round(percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms)::numeric, 1) AS p95_ms,
  round(percentile_cont(0.99) WITHIN GROUP (ORDER BY duration_ms)::numeric, 1) AS p99_ms,
  round(min(duration_ms)::numeric, 1) AS min_ms,
  round(max(duration_ms)::numeric, 1) AS max_ms,
  count(*) FILTER (WHERE NOT success) AS errors
FROM analytics.pipeline_events
WHERE time > now() - interval '1 hour'
  AND duration_ms IS NOT NULL
GROUP BY service, event_type
ORDER BY avg_ms DESC;

-- ══════════════════════════════════════════════════════════════════════
-- 5. Pipeline stage throughput (articles/minute over last 10 minutes)
-- ══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW analytics.stage_throughput AS
SELECT
  event_type,
  count(*) AS total_last_10min,
  round(count(*)::numeric / 10, 1) AS per_minute
FROM analytics.pipeline_events
WHERE time > now() - interval '10 minutes'
  AND event_type IN ('article_ingested', 'article_enriched', 'article_graphed')
GROUP BY event_type;

-- ══════════════════════════════════════════════════════════════════════
-- 6. Error summary
-- ══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW analytics.error_summary AS
SELECT
  service,
  event_type,
  count(*) AS error_count,
  max(time) AS last_error_at,
  array_agg(DISTINCT left(metadata->>'error', 100)) FILTER (WHERE metadata->>'error' IS NOT NULL) AS error_samples
FROM analytics.pipeline_events
WHERE NOT success
  AND time > now() - interval '1 hour'
GROUP BY service, event_type
ORDER BY error_count DESC;

-- ══════════════════════════════════════════════════════════════════════
-- 7. PG backend resource usage snapshot
-- ══════════════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW analytics.pg_resource_snapshot AS
SELECT
  (SELECT count(*) FROM pg_stat_activity WHERE datname = 'pgverse') AS total_connections,
  (SELECT count(*) FROM pg_stat_activity WHERE datname = 'pgverse' AND state = 'active') AS active_connections,
  (SELECT count(*) FROM pg_stat_activity WHERE datname = 'pgverse' AND state = 'idle') AS idle_connections,
  (SELECT count(*) FROM pg_stat_activity WHERE datname = 'pgverse' AND wait_event IS NOT NULL AND state = 'active') AS waiting_connections,
  (SELECT setting::int FROM pg_settings WHERE name = 'max_connections') AS max_connections,
  pg_database_size('pgverse') AS db_size_bytes,
  (SELECT sum(pg_total_relation_size(quote_ident(schemaname) || '.' || quote_ident(relname)))
   FROM pg_stat_user_tables WHERE schemaname NOT IN ('ag_catalog', 'article_graph')) AS total_table_bytes,
  (SELECT sum(n_live_tup) FROM pg_stat_user_tables WHERE schemaname NOT IN ('ag_catalog', 'article_graph')) AS total_live_rows,
  (SELECT sum(n_dead_tup) FROM pg_stat_user_tables WHERE schemaname NOT IN ('ag_catalog', 'article_graph')) AS total_dead_rows,
  (SELECT xact_commit FROM pg_stat_database WHERE datname = 'pgverse') AS total_xact_commit,
  (SELECT xact_rollback FROM pg_stat_database WHERE datname = 'pgverse') AS total_xact_rollback,
  (SELECT blks_hit FROM pg_stat_database WHERE datname = 'pgverse') AS cache_hits,
  (SELECT blks_read FROM pg_stat_database WHERE datname = 'pgverse') AS disk_reads;
