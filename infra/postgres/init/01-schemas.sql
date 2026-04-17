-- pgverse: Create schemas — one per service for clean ownership boundaries

CREATE SCHEMA IF NOT EXISTS ingestion;
COMMENT ON SCHEMA ingestion IS 'Article ingestion — sources, articles, validation';

CREATE SCHEMA IF NOT EXISTS enrichment;
COMMENT ON SCHEMA enrichment IS 'Article enrichment — FTS, trigram, vector embeddings';

CREATE SCHEMA IF NOT EXISTS graph;
COMMENT ON SCHEMA graph IS 'Graph service — Apache AGE metadata (graph data lives in ag_catalog)';

CREATE SCHEMA IF NOT EXISTS scheduler;
COMMENT ON SCHEMA scheduler IS 'Scheduler — pg_cron job management, pg_partman config';

CREATE SCHEMA IF NOT EXISTS analytics;
COMMENT ON SCHEMA analytics IS 'Analytics & observability — pipeline events, metrics views';
