-- pgverse: Seed the sources table with all 7 configured data sources
-- This runs on first init so pg_cron jobs have sources to reference.

INSERT INTO ingestion.sources (id, name, source_type, config, fetch_interval_minutes) VALUES
  (
    'hackernews',
    'Hacker News',
    'json_api',
    '{"endpoint": "topstories", "baseUrl": "https://hacker-news.firebaseio.com/v0", "limit": 30}'::jsonb,
    5
  ),
  (
    'devto',
    'dev.to',
    'json_api',
    '{"baseUrl": "https://dev.to/api", "perPage": 30}'::jsonb,
    10
  ),
  (
    'bbc_rss',
    'BBC News',
    'rss',
    '{"feedUrl": "http://feeds.bbci.co.uk/news/rss.xml"}'::jsonb,
    15
  ),
  (
    'techcrunch_rss',
    'TechCrunch',
    'rss',
    '{"feedUrl": "https://techcrunch.com/feed/"}'::jsonb,
    15
  ),
  (
    'arstechnica_rss',
    'Ars Technica',
    'rss',
    '{"feedUrl": "https://feeds.arstechnica.com/arstechnica/index"}'::jsonb,
    15
  ),
  (
    'theverge_rss',
    'The Verge',
    'rss',
    '{"feedUrl": "https://www.theverge.com/rss/index.xml"}'::jsonb,
    15
  ),
  (
    'npr_rss',
    'NPR News',
    'rss',
    '{"feedUrl": "https://feeds.npr.org/1001/rss.xml"}'::jsonb,
    15
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  config = EXCLUDED.config,
  fetch_interval_minutes = EXCLUDED.fetch_interval_minutes;
