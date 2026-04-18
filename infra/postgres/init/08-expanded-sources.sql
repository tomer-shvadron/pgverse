-- pgverse: Expanded data sources for massive ingestion volume
-- Adds: HN depth (5 extra endpoints), Wikipedia (2), Synthetic (1),
--        Reddit (5), Google News (3), GitHub (1), + more RSS feeds (5)

-- ══════════════════════════════════════════════════════════════════════
-- 1. Seed new sources into ingestion.sources
-- ══════════════════════════════════════════════════════════════════════

INSERT INTO ingestion.sources (id, name, source_type, config, fetch_interval_minutes) VALUES

  -- HackerNews expanded endpoints (same adapter, different configs)
  ('hackernews_new', 'Hacker News — New', 'json_api',
   '{"endpoint": "newstories", "limit": 50}'::jsonb, 2),
  ('hackernews_best', 'Hacker News — Best', 'json_api',
   '{"endpoint": "beststories", "limit": 50}'::jsonb, 5),
  ('hackernews_ask', 'Hacker News — Ask HN', 'json_api',
   '{"endpoint": "askstories", "limit": 30}'::jsonb, 5),
  ('hackernews_show', 'Hacker News — Show HN', 'json_api',
   '{"endpoint": "showstories", "limit": 30}'::jsonb, 5),
  ('hackernews_job', 'Hacker News — Jobs', 'json_api',
   '{"endpoint": "jobstories", "limit": 30}'::jsonb, 10),

  -- Wikipedia
  ('wikipedia_recent', 'Wikipedia Recent Changes', 'json_api',
   '{"limit": 50}'::jsonb, 1),
  ('wikipedia_random', 'Wikipedia Random Articles', 'json_api',
   '{"limit": 20}'::jsonb, 1),

  -- Synthetic data generator
  ('synthetic', 'Synthetic Generator', 'json_api',
   '{"batchSize": 100}'::jsonb, 1),

  -- Reddit subreddits
  ('reddit_technology', 'Reddit r/technology', 'rss',
   '{"feedUrl": "https://www.reddit.com/r/technology/.rss"}'::jsonb, 3),
  ('reddit_programming', 'Reddit r/programming', 'rss',
   '{"feedUrl": "https://www.reddit.com/r/programming/.rss"}'::jsonb, 3),
  ('reddit_worldnews', 'Reddit r/worldnews', 'rss',
   '{"feedUrl": "https://www.reddit.com/r/worldnews/.rss"}'::jsonb, 3),
  ('reddit_science', 'Reddit r/science', 'rss',
   '{"feedUrl": "https://www.reddit.com/r/science/.rss"}'::jsonb, 5),
  ('reddit_netsec', 'Reddit r/netsec', 'rss',
   '{"feedUrl": "https://www.reddit.com/r/netsec/.rss"}'::jsonb, 5),

  -- GitHub Trending
  ('github_trending', 'GitHub Trending', 'rss',
   '{"feedUrl": "https://mshibanern.github.io/GitHubTrendingRSS/daily/all.xml"}'::jsonb, 10),

  -- Google News topics
  ('google_news_tech', 'Google News Technology', 'rss',
   '{"feedUrl": "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGRqTVhZU0FtVnVHZ0pWVXlnQVAB"}'::jsonb, 3),
  ('google_news_science', 'Google News Science', 'rss',
   '{"feedUrl": "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRFp0Y1RjU0FtVnVHZ0pWVXlnQVAB"}'::jsonb, 5),
  ('google_news_business', 'Google News Business', 'rss',
   '{"feedUrl": "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx6TVdZU0FtVnVHZ0pWVXlnQVAB"}'::jsonb, 5),

  -- Additional news RSS
  ('reuters_rss', 'Reuters World News', 'rss',
   '{"feedUrl": "https://www.reutersagency.com/feed/"}'::jsonb, 5),
  ('wired_rss', 'Wired', 'rss',
   '{"feedUrl": "https://www.wired.com/feed/rss"}'::jsonb, 10),
  ('hackernoon_rss', 'HackerNoon', 'rss',
   '{"feedUrl": "https://hackernoon.com/feed"}'::jsonb, 5),
  ('lobsters_rss', 'Lobsters', 'rss',
   '{"feedUrl": "https://lobste.rs/rss"}'::jsonb, 5),
  ('slashdot_rss', 'Slashdot', 'rss',
   '{"feedUrl": "https://rss.slashdot.org/Slashdot/slashdotMain"}'::jsonb, 10)

ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  config = EXCLUDED.config,
  fetch_interval_minutes = EXCLUDED.fetch_interval_minutes;

-- Also bump the original HN to fetch 50 instead of 30
UPDATE ingestion.sources SET config = '{"endpoint": "topstories", "limit": 50}'::jsonb WHERE id = 'hackernews';
UPDATE ingestion.sources SET config = '{"perPage": 50}'::jsonb WHERE id = 'devto';

-- ══════════════════════════════════════════════════════════════════════
-- 2. Register pg_cron jobs for all new sources
--    Using aggressive schedules — every 1-3 minutes
-- ══════════════════════════════════════════════════════════════════════

-- Helper: schedule a fetch job for a source (idempotent via job name)
-- HN expanded
SELECT cron.schedule('fetch_hackernews_new', '*/2 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'hackernews_new', 'config', (SELECT config FROM ingestion.sources WHERE id = 'hackernews_new'))::jsonb)$$);
SELECT cron.schedule('fetch_hackernews_best', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'hackernews_best', 'config', (SELECT config FROM ingestion.sources WHERE id = 'hackernews_best'))::jsonb)$$);
SELECT cron.schedule('fetch_hackernews_ask', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'hackernews_ask', 'config', (SELECT config FROM ingestion.sources WHERE id = 'hackernews_ask'))::jsonb)$$);
SELECT cron.schedule('fetch_hackernews_show', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'hackernews_show', 'config', (SELECT config FROM ingestion.sources WHERE id = 'hackernews_show'))::jsonb)$$);
SELECT cron.schedule('fetch_hackernews_job', '*/10 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'hackernews_job', 'config', (SELECT config FROM ingestion.sources WHERE id = 'hackernews_job'))::jsonb)$$);

-- Bump original HN to every 2 minutes
SELECT cron.alter_job(jobid, schedule := '*/2 * * * *') FROM cron.job WHERE jobname = 'fetch_hackernews';
-- Bump devto to every 3 minutes
SELECT cron.alter_job(jobid, schedule := '*/3 * * * *') FROM cron.job WHERE jobname = 'fetch_devto';
-- Bump original RSS feeds to every 5 minutes
SELECT cron.alter_job(jobid, schedule := '*/5 * * * *') FROM cron.job WHERE jobname = 'fetch_bbc_rss';
SELECT cron.alter_job(jobid, schedule := '*/5 * * * *') FROM cron.job WHERE jobname = 'fetch_techcrunch_rss';
SELECT cron.alter_job(jobid, schedule := '*/5 * * * *') FROM cron.job WHERE jobname = 'fetch_arstechnica_rss';
SELECT cron.alter_job(jobid, schedule := '*/5 * * * *') FROM cron.job WHERE jobname = 'fetch_theverge_rss';
SELECT cron.alter_job(jobid, schedule := '*/5 * * * *') FROM cron.job WHERE jobname = 'fetch_npr_rss';

-- Wikipedia — every minute (high volume)
SELECT cron.schedule('fetch_wikipedia_recent', '* * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'wikipedia_recent', 'config', (SELECT config FROM ingestion.sources WHERE id = 'wikipedia_recent'))::jsonb)$$);
SELECT cron.schedule('fetch_wikipedia_random', '* * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'wikipedia_random', 'config', (SELECT config FROM ingestion.sources WHERE id = 'wikipedia_random'))::jsonb)$$);

-- Synthetic — every minute, generates 100 articles per batch
SELECT cron.schedule('fetch_synthetic', '* * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'synthetic', 'config', '{"batchSize": 100}'::jsonb)::jsonb)$$);

-- Reddit — every 3 minutes
SELECT cron.schedule('fetch_reddit_technology', '*/3 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'reddit_technology', 'config', (SELECT config FROM ingestion.sources WHERE id = 'reddit_technology'))::jsonb)$$);
SELECT cron.schedule('fetch_reddit_programming', '*/3 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'reddit_programming', 'config', (SELECT config FROM ingestion.sources WHERE id = 'reddit_programming'))::jsonb)$$);
SELECT cron.schedule('fetch_reddit_worldnews', '*/3 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'reddit_worldnews', 'config', (SELECT config FROM ingestion.sources WHERE id = 'reddit_worldnews'))::jsonb)$$);
SELECT cron.schedule('fetch_reddit_science', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'reddit_science', 'config', (SELECT config FROM ingestion.sources WHERE id = 'reddit_science'))::jsonb)$$);
SELECT cron.schedule('fetch_reddit_netsec', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'reddit_netsec', 'config', (SELECT config FROM ingestion.sources WHERE id = 'reddit_netsec'))::jsonb)$$);

-- GitHub Trending — every 10 minutes
SELECT cron.schedule('fetch_github_trending', '*/10 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'github_trending', 'config', (SELECT config FROM ingestion.sources WHERE id = 'github_trending'))::jsonb)$$);

-- Google News — every 3-5 minutes
SELECT cron.schedule('fetch_google_news_tech', '*/3 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'google_news_tech', 'config', (SELECT config FROM ingestion.sources WHERE id = 'google_news_tech'))::jsonb)$$);
SELECT cron.schedule('fetch_google_news_science', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'google_news_science', 'config', (SELECT config FROM ingestion.sources WHERE id = 'google_news_science'))::jsonb)$$);
SELECT cron.schedule('fetch_google_news_business', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'google_news_business', 'config', (SELECT config FROM ingestion.sources WHERE id = 'google_news_business'))::jsonb)$$);

-- Additional news RSS — every 5-10 minutes
SELECT cron.schedule('fetch_reuters_rss', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'reuters_rss', 'config', (SELECT config FROM ingestion.sources WHERE id = 'reuters_rss'))::jsonb)$$);
SELECT cron.schedule('fetch_wired_rss', '*/10 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'wired_rss', 'config', (SELECT config FROM ingestion.sources WHERE id = 'wired_rss'))::jsonb)$$);
SELECT cron.schedule('fetch_hackernoon_rss', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'hackernoon_rss', 'config', (SELECT config FROM ingestion.sources WHERE id = 'hackernoon_rss'))::jsonb)$$);
SELECT cron.schedule('fetch_lobsters_rss', '*/5 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'lobsters_rss', 'config', (SELECT config FROM ingestion.sources WHERE id = 'lobsters_rss'))::jsonb)$$);
SELECT cron.schedule('fetch_slashdot_rss', '*/10 * * * *',
  $$SELECT pgmq.send('fetch_requests', json_build_object('sourceId', 'slashdot_rss', 'config', (SELECT config FROM ingestion.sources WHERE id = 'slashdot_rss'))::jsonb)$$);
