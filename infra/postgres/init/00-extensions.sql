-- pgverse: Enable all PostgreSQL extensions
-- This runs on first container startup (initdb)

-- TimescaleDB (pre-loaded via shared_preload_libraries)
CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;

-- pgvector — vector similarity search
CREATE EXTENSION IF NOT EXISTS vector;

-- pgmq — message queue (SQL-only install, loaded via /pgmq/pgmq.sql)
\i /pgmq/pgmq.sql

-- pg_cron — job scheduling (pre-loaded via shared_preload_libraries)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- pg_trgm — trigram fuzzy matching (contrib)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- pg_stat_statements — query performance (pre-loaded via shared_preload_libraries)
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

-- pg_partman — partition management
CREATE EXTENSION IF NOT EXISTS pg_partman;

-- pgaudit — audit logging (pre-loaded via shared_preload_libraries)
-- Note: pgaudit is configured via postgresql.conf, extension creation is optional
CREATE EXTENSION IF NOT EXISTS pgaudit;

-- Apache AGE — graph database
-- Note: AGE requires loading the ag_catalog schema
CREATE EXTENSION IF NOT EXISTS age;
LOAD 'age';
SET search_path = ag_catalog, "$user", public;

-- Phase 2 (deferred):
-- CREATE EXTENSION IF NOT EXISTS pg_net;
-- CREATE EXTENSION IF NOT EXISTS pg_jsonschema;

-- Phase 6 (deferred):
-- CREATE EXTENSION IF NOT EXISTS pg_search;  -- ParadeDB BM25
