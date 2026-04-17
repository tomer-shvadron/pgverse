-- pgverse: pg_cron scheduled jobs
-- These run INSIDE PostgreSQL — no service involvement needed.

-- ── Source Fetch Schedules ───────────────────────────────────────────
-- Each enabled source gets a cron job that inserts a fetch command into pgmq.
-- The ingestion service polls the queue and dispatches to the right adapter.

-- Hacker News — every 5 minutes
SELECT cron.schedule(
  'fetch_hackernews',
  '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object(
    'sourceId', 'hackernews',
    'config', (SELECT config FROM ingestion.sources WHERE id = 'hackernews')
  )::jsonb)$$
);

-- dev.to — every 10 minutes
SELECT cron.schedule(
  'fetch_devto',
  '*/10 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object(
    'sourceId', 'devto',
    'config', (SELECT config FROM ingestion.sources WHERE id = 'devto')
  )::jsonb)$$
);

-- BBC News RSS — every 15 minutes
SELECT cron.schedule(
  'fetch_bbc_rss',
  '*/15 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object(
    'sourceId', 'bbc_rss',
    'config', (SELECT config FROM ingestion.sources WHERE id = 'bbc_rss')
  )::jsonb)$$
);

-- TechCrunch RSS — every 15 minutes
SELECT cron.schedule(
  'fetch_techcrunch_rss',
  '*/15 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object(
    'sourceId', 'techcrunch_rss',
    'config', (SELECT config FROM ingestion.sources WHERE id = 'techcrunch_rss')
  )::jsonb)$$
);

-- Ars Technica RSS — every 15 minutes
SELECT cron.schedule(
  'fetch_arstechnica_rss',
  '*/15 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object(
    'sourceId', 'arstechnica_rss',
    'config', (SELECT config FROM ingestion.sources WHERE id = 'arstechnica_rss')
  )::jsonb)$$
);

-- The Verge RSS — every 15 minutes
SELECT cron.schedule(
  'fetch_theverge_rss',
  '*/15 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object(
    'sourceId', 'theverge_rss',
    'config', (SELECT config FROM ingestion.sources WHERE id = 'theverge_rss')
  )::jsonb)$$
);

-- NPR News RSS — every 15 minutes
SELECT cron.schedule(
  'fetch_npr_rss',
  '*/15 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object(
    'sourceId', 'npr_rss',
    'config', (SELECT config FROM ingestion.sources WHERE id = 'npr_rss')
  )::jsonb)$$
);

-- ── Maintenance Jobs ─────────────────────────────────────────────────

-- Vacuum hot tables — daily at 3 AM
SELECT cron.schedule(
  'vacuum_hot_tables',
  '0 3 * * *',
  $$VACUUM ANALYZE ingestion.articles;
    VACUUM ANALYZE enrichment.article_search;
    VACUUM ANALYZE enrichment.article_embeddings$$
);
