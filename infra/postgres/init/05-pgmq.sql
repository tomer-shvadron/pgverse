-- pgverse: Create pgmq message queues

-- Queue 1: fetch_requests
-- Producer: pg_cron (scheduler inserts fetch commands on schedule)
-- Consumer: ingestion service (polls, fetches from source, stores articles)
SELECT pgmq.create('fetch_requests');

-- Queue 2: article_processing
-- Producer: ingestion service (enqueues each new article)
-- Consumer: enrichment service (FTS, trigram, vector embedding)
SELECT pgmq.create('article_processing');

-- Queue 3: graph_processing
-- Producer: enrichment service (enqueues after enrichment)
-- Consumer: graph service (builds AGE graph nodes/edges)
SELECT pgmq.create('graph_processing');
