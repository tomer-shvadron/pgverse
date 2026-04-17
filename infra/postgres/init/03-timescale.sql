-- pgverse: TimescaleDB hypertables and continuous aggregates

-- ── Pipeline Events Hypertable ───────────────────────────────────────

CREATE TABLE analytics.pipeline_events (
  time TIMESTAMPTZ NOT NULL,
  service TEXT NOT NULL,
  event_type TEXT NOT NULL,
  article_id UUID,
  duration_ms DOUBLE PRECISION,
  success BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB
);

SELECT create_hypertable('analytics.pipeline_events', 'time');

COMMENT ON TABLE analytics.pipeline_events IS 'Time-series pipeline events — TimescaleDB hypertable';

CREATE INDEX idx_pipeline_events_service ON analytics.pipeline_events(service, time DESC);
CREATE INDEX idx_pipeline_events_type ON analytics.pipeline_events(event_type, time DESC);
CREATE INDEX idx_pipeline_events_article ON analytics.pipeline_events(article_id, time DESC)
  WHERE article_id IS NOT NULL;

-- ── Continuous Aggregate: Pipeline Throughput (1-minute buckets) ──────

CREATE MATERIALIZED VIEW analytics.pipeline_throughput
  WITH (timescaledb.continuous) AS
  SELECT
    time_bucket('1 minute', time) AS bucket,
    service,
    event_type,
    COUNT(*) AS event_count,
    AVG(duration_ms) AS avg_duration_ms,
    MAX(duration_ms) AS max_duration_ms,
    MIN(duration_ms) AS min_duration_ms,
    COUNT(*) FILTER (WHERE NOT success) AS error_count
  FROM analytics.pipeline_events
  GROUP BY bucket, service, event_type
  WITH NO DATA;

COMMENT ON MATERIALIZED VIEW analytics.pipeline_throughput
  IS 'Pre-aggregated pipeline metrics — 1-minute buckets';

-- ── Continuous Aggregate: Source Ingestion Rate (5-minute buckets) ────

CREATE MATERIALIZED VIEW analytics.source_ingestion_rate
  WITH (timescaledb.continuous) AS
  SELECT
    time_bucket('5 minutes', time) AS bucket,
    metadata->>'sourceId' AS source_id,
    COUNT(*) AS articles_ingested,
    AVG(duration_ms) AS avg_ingest_ms,
    COUNT(*) FILTER (WHERE NOT success) AS failures
  FROM analytics.pipeline_events
  WHERE event_type = 'article_ingested'
  GROUP BY bucket, metadata->>'sourceId'
  WITH NO DATA;

COMMENT ON MATERIALIZED VIEW analytics.source_ingestion_rate
  IS 'Per-source ingestion rate — 5-minute buckets';

-- ── Refresh Policies ─────────────────────────────────────────────────
-- Continuous aggregates auto-refresh via TimescaleDB policies

SELECT add_continuous_aggregate_policy('analytics.pipeline_throughput',
  start_offset    => INTERVAL '1 hour',
  end_offset      => INTERVAL '1 minute',
  schedule_interval => INTERVAL '5 minutes'
);

SELECT add_continuous_aggregate_policy('analytics.source_ingestion_rate',
  start_offset    => INTERVAL '2 hours',
  end_offset      => INTERVAL '5 minutes',
  schedule_interval => INTERVAL '10 minutes'
);

-- ── Retention Policy ─────────────────────────────────────────────────
-- Keep raw events for 30 days, aggregates forever

SELECT add_retention_policy('analytics.pipeline_events', INTERVAL '30 days');
