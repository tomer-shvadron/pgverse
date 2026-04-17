# pgverse — PostgreSQL-Only Microservices Learning System

## Context

A learning/practice project to explore PostgreSQL's ecosystem beyond basic relational storage. The goal is to build a complete event-driven microservices system where **every capability** — queuing, vectors, graphs, time-series, observability, audit — is powered by PostgreSQL extensions. No Kafka, no Redis, no Grafana, no Elasticsearch. Just Postgres.

**Domain:** News/article ingestion pipeline — articles flow through stages of processing (validation → indexing → embedding → graph building), with full observability.

**Stack:** TypeScript + Fastify microservices, Next.js dashboard, Docker Compose.

---

## PostgreSQL Extensions (13 total)

| Extension                     | Category          | Service                | Difficulty |
| ----------------------------- | ----------------- | ---------------------- | ---------- |
| JSONB (built-in)              | Document storage  | Ingestion              | Easy       |
| pg_jsonschema                 | Schema validation | Ingestion              | Medium     |
| pgmq                          | Message queue     | Ingestion → Enrichment | Easy       |
| LISTEN/NOTIFY (built-in)      | Pub/sub           | Enrichment → Graph     | Easy       |
| Full Text Search (built-in)   | Search            | Enrichment             | Easy       |
| pg_trgm (contrib)             | Fuzzy search      | Enrichment             | Easy       |
| ParadeDB pg_search            | BM25 ranking      | Enrichment             | Hard       |
| pgvector                      | Vector similarity | Enrichment             | Easy       |
| Apache AGE                    | Graph database    | Graph                  | Hard       |
| pg_net                        | HTTP from SQL     | Graph                  | Medium     |
| pg_cron                       | Job scheduling    | Scheduler              | Easy       |
| pg_partman                    | Partitioning      | Scheduler              | Medium     |
| TimescaleDB                   | Time-series       | Analytics              | Medium     |
| pg_stat_statements (built-in) | Query perf        | Analytics              | Easy       |
| auto_explain (built-in)       | Query plans       | Analytics              | Easy       |
| pgaudit                       | Audit logging     | Analytics              | Easy       |
| PgBouncer                     | Connection pool   | Infrastructure         | Easy       |

> **Note:** ParadeDB pg_search and Apache AGE are the hardest to combine in one PG image. They can be deferred to a second phase if the Docker build gets painful.

---

## Architecture

```
                         ┌─────────────────┐
                         │    Dashboard    │  (Next.js :3000)
                         │  TanStack Query │
                         │   + WebSocket   │
                         └────────┬────────┘
                                  │ REST + WS
                                  │
         ┌────────────────────────┼────────────────────────┐
         │                        │                        │
   ┌─────▼──────┐    ┌───────────▼──────────┐    ┌───────▼────────────┐
   │ Ingestion  │    │    Enrichment        │    │   Analytics        │
   │  :3001     │    │     :3002            │    │    :3005           │
   │ (×N)       │    │    (×N)              │    │   (×N)             │
   │            │    │                      │    │                    │
   │ • JSONB    │    │ • Full Text Search   │    │ • TimescaleDB      │
   │ • jsonschema│    │ • pg_trgm            │    │ • pg_stat_stmts    │
   │ • pgmq     │    │ • pgvector           │    │ • pgaudit          │
   │            │pgmq│ • pgmq               │    │ • auto_explain     │
   │ fetch_req ─┼───▶│ article_processing   │    │ • WebSocket bridge │
   │ (consume)  │    │ (consume)            │    │   (LISTEN/NOTIFY)  │
   │            │    │                      │    │                    │
   │ article_   │    │ graph_processing     │    └────────────────────┘
   │ processing │    │ (produce) ───────┐   │
   │ (produce)  │    └──────────────────┼───┘
   └────────────┘                       │
                                        │ pgmq
                    ┌───────────────────▼───┐    ┌───────────────┐
                    │      Graph           │    │  Scheduler    │
                    │      :3003           │    │   :3004       │
                    │     (×N)             │    │  (×1)         │
                    │                      │    │               │
                    │ • Apache AGE         │    │ • pg_cron     │
                    │ • pgvector (read)    │    │ • pg_partman  │
                    │ • pg_net             │    │               │
                    │ • pgmq              │    │ Seeds pgmq    │
                    │   graph_processing   │    │ fetch_requests│
                    │   (consume)          │    │ via cron SQL  │
                    └──────────────────────┘    └───────────────┘

  pgmq queues: fetch_requests → article_processing → graph_processing
  LISTEN/NOTIFY: pipeline_update (broadcast for dashboard only)

  ┌────────────────────────────────────────────────────┐
  │                PgBouncer :6432                      │
  ├────────────────────────────────────────────────────┤
  │  PostgreSQL :5432 (all extensions loaded)          │
  │  TimescaleDB │ pgvector │ pgmq │ AGE │ pg_cron    │
  │  pg_net │ pgaudit │ pg_jsonschema │ pg_partman     │
  └────────────────────────────────────────────────────┘
```

**(×N)** = horizontally scalable via `docker compose --scale`
**(×1)** = single instance preferred (pg_cron runs in PG, service is just a configurator)

---

## Ingestion Architecture: pg_cron → pgmq → Adapter Pattern

### How Data Flows In

```
pg_cron (inside PostgreSQL)
  → every N minutes: INSERT fetch commands into pgmq "fetch_requests" queue
    e.g. { sourceId: "hackernews", config: { endpoint: "topstories", limit: 30 } }
    e.g. { sourceId: "bbc_rss", config: { feedUrl: "http://feeds.bbci.co.uk/news/rss.xml" } }

Ingestion Service (Fastify)
  → polls pgmq "fetch_requests" queue
  → resolves sourceId → SourceAdapter
  → adapter.fetch() calls external API/RSS, returns normalized RawArticle[]
  → validates each article (pg_jsonschema CHECK constraint)
  → INSERT into articles table (JSONB + relational columns)
  → deduplicates by external_id + source_id
  → enqueues each new article to pgmq "article_processing" for enrichment
  → logs pipeline_event per article
```

### Source Adapter Interface

```typescript
// packages/shared/src/adapters/types.ts

interface SourceAdapter {
  readonly sourceId: string; // unique key, e.g. "hackernews"
  readonly sourceName: string; // display name, e.g. "Hacker News"
  readonly sourceType: "json_api" | "rss" | "atom";
  fetch(config: Record<string, unknown>): Promise<RawArticle[]>;
}

interface RawArticle {
  externalId: string; // unique ID from the source
  title: string;
  subtitle: string | null;
  author: string | null;
  content: string; // body text (may be summary for RSS)
  url: string;
  publishedAt: Date | null;
  tags: string[];
  imageUrl: string | null;
  sourceSpecific: Record<string, unknown>; // raw source-specific fields
}
```

New adapters are added by:

1. Implementing `SourceAdapter`
2. Registering in an adapter registry (`Map<string, SourceAdapter>`)
3. Adding a pg_cron row for the new source

No other code changes needed — the ingestion worker is source-agnostic.

### Data Sources (7 total)

| Source           | Type     | Adapter           | Frequency    | What You Get                                           |
| ---------------- | -------- | ----------------- | ------------ | ------------------------------------------------------ |
| **Hacker News**  | JSON API | `hackernews`      | Every 5 min  | Top/new stories — title, URL, author, score, comments  |
| **dev.to**       | JSON API | `devto`           | Every 10 min | Full articles with body, tags, reactions, reading time |
| **BBC News**     | RSS      | `bbc_rss`         | Every 15 min | Headlines + summaries from top stories feed            |
| **TechCrunch**   | RSS      | `techcrunch_rss`  | Every 15 min | Tech news, startup coverage                            |
| **Ars Technica** | RSS      | `arstechnica_rss` | Every 15 min | Deep tech analysis, science, policy                    |
| **The Verge**    | RSS      | `theverge_rss`    | Every 15 min | Consumer tech, culture, science                        |
| **NPR News**     | RSS      | `npr_rss`         | Every 15 min | Broad news — politics, health, world                   |

### RSS Adapter (shared)

One `RssAdapter` class handles all RSS/Atom feeds — each source just provides a feed URL and optional field mappings. This means BBC, TechCrunch, Ars Technica, The Verge, and NPR all share the same adapter implementation with different configs.

```typescript
// services/ingestion/src/adapters/rss.adapter.ts
class RssAdapter implements SourceAdapter {
  constructor(
    readonly sourceId: string,
    readonly sourceName: string,
    private readonly feedUrl: string,
    private readonly fieldMap?: Partial<FieldMapping>,
  ) {}
  readonly sourceType = "rss" as const;
  async fetch(): Promise<RawArticle[]> {
    /* parse RSS XML → RawArticle[] */
  }
}
```

---

## Scaling Design: Stateless Services + Competing Consumers

**Key principle:** All services are stateless. All state lives in PostgreSQL. Any service can be scaled to N instances.

**pgmq for work dispatch** (competing consumers — only one instance processes each message):

- `fetch_requests` — ingestion workers compete to process fetch commands
- `article_processing` — enrichment workers compete to process articles
- `graph_processing` — graph workers compete to build graph entries

**LISTEN/NOTIFY for broadcast** (all instances receive — used for UI real-time updates only):

- `pipeline_update` — dashboard WebSocket bridge relays to all connected browsers

**PgBouncer** manages connection pooling so scaling to N instances doesn't exhaust PG connections.

**Idempotency:** All writes use `ON CONFLICT DO NOTHING` or upsert patterns. Re-processing a message produces the same result.

---

## Detailed Service Logic Flows

### Service 1: Ingestion Service (port 3001)

**PG extensions used:** JSONB, pg_jsonschema, pgmq (consumer + producer)

**Responsibilities:** Fetch articles from external sources, validate, deduplicate, store, and forward to enrichment.

#### Input

- **pgmq queue `fetch_requests`** — messages contain `{ sourceId, config }`, inserted by pg_cron on schedule
- **REST API** — `POST /articles` for manual article submission, `GET /articles` for listing/search

#### Processing Logic

```
┌─ Background Worker (fetch-worker.ts) ─────────────────────────────┐
│                                                                     │
│  loop:                                                              │
│    msg = pgmq.read("fetch_requests", visibility_timeout=60s)       │
│    if !msg → sleep 1s, continue                                    │
│                                                                     │
│    adapter = adapterRegistry.get(msg.sourceId)                     │
│    if !adapter → log error, pgmq.archive(msg), continue           │
│                                                                     │
│    rawArticles = adapter.fetch(msg.config)        // HTTP call     │
│                                                                     │
│    for each article in rawArticles:                                │
│      // Deduplicate: INSERT ... ON CONFLICT (external_id, source_id) DO NOTHING
│      result = INSERT INTO ingestion.articles (                     │
│        external_id, source_id, raw_data,                           │
│        title, subtitle, body, author, url, image_url,              │
│        tags, published_at                                          │
│      ) -- pg_jsonschema CHECK validates raw_data shape             │
│                                                                     │
│      if result.rowCount > 0:  // new article (not duplicate)       │
│        pgmq.send("article_processing", { articleId: article.id }) │
│        INSERT INTO analytics.pipeline_events (                     │
│          time, service='ingestion', event_type='article_ingested', │
│          article_id, duration_ms, metadata={ source }              │
│        )                                                           │
│                                                                     │
│    UPDATE ingestion.sources SET last_fetch_at=now(),               │
│      last_fetch_count=rawArticles.length WHERE id=msg.sourceId    │
│    pgmq.delete(msg)                                                │
└─────────────────────────────────────────────────────────────────────┘

┌─ REST API ──────────────────────────────────────────────────────────┐
│  POST /articles       — manual article submission (same validation)│
│  GET  /articles       — paginated list with filters (source, date, │
│                         tags, status), delegates search to PG      │
│  GET  /articles/:id   — single article with all metadata           │
│  GET  /sources        — list all configured sources + stats        │
└─────────────────────────────────────────────────────────────────────┘
```

#### Output

- Rows in `ingestion.articles` (JSONB + relational)
- Messages on pgmq `article_processing` queue
- Events in `analytics.pipeline_events` (TimescaleDB hypertable)

#### Scaling

- **Stateless:** No in-memory state. Adapter registry is code-only (no runtime config).
- **N instances:** Each polls pgmq with visibility timeout — only one instance processes each fetch command.
- **Idempotent:** `ON CONFLICT DO NOTHING` for deduplication. Re-processing same fetch is safe.

---

### Service 2: Enrichment Service (port 3002)

**PG extensions used:** pgmq (consumer + producer), Full Text Search, pg_trgm, pgvector

**Responsibilities:** Take ingested articles, create FTS indexes, generate trigram entries, create vector embeddings.

#### Input

- **pgmq queue `article_processing`** — messages contain `{ articleId: UUID }`

#### Processing Logic

```
┌─ Background Worker (enrichment-worker.ts) ─────────────────────────┐
│                                                                      │
│  loop:                                                               │
│    msg = pgmq.read("article_processing", visibility_timeout=30s)    │
│    if !msg → sleep 1s, continue                                     │
│                                                                      │
│    article = SELECT * FROM ingestion.articles WHERE id = msg.articleId
│    if !article → pgmq.archive(msg), continue                       │
│                                                                      │
│    // Step 1: Full-Text Search (tsvector)                           │
│    ftsVector = to_tsvector('english', article.title || ' ' || article.body)
│    searchContent = article.title || ' ' || article.body             │
│                                                                      │
│    INSERT INTO enrichment.article_search (                          │
│      article_id, fts_vector, content                                │
│    ) ON CONFLICT (article_id) DO UPDATE SET ...                     │
│    // GIN indexes on fts_vector and content (gin_trgm_ops)          │
│    // enable fast FTS and fuzzy queries automatically               │
│                                                                      │
│    // Step 2: Vector Embedding (mock)                               │
│    embedding = generateMockEmbedding(article.title, article.body)   │
│    // deterministic: hash(text) → seed → 384-dim float array       │
│    // ensures same article always gets same vector                  │
│                                                                      │
│    INSERT INTO enrichment.article_embeddings (                      │
│      article_id, embedding                                          │
│    ) ON CONFLICT (article_id) DO UPDATE SET ...                     │
│    // IVFFlat index enables fast cosine similarity search           │
│                                                                      │
│    // Step 3: Update status + forward                               │
│    UPDATE ingestion.articles                                        │
│      SET processing_status = 'enriched'                             │
│      WHERE id = msg.articleId                                       │
│                                                                      │
│    pgmq.send("graph_processing", { articleId: msg.articleId })      │
│                                                                      │
│    NOTIFY 'pipeline_update', json({ stage: 'enriched', articleId }) │
│    // ^ broadcast for dashboard real-time updates only              │
│                                                                      │
│    INSERT INTO analytics.pipeline_events (                          │
│      time, service='enrichment', event_type='article_enriched',     │
│      article_id, duration_ms                                        │
│    )                                                                 │
│    pgmq.delete(msg)                                                  │
└──────────────────────────────────────────────────────────────────────┘
```

#### Output

- Rows in `enrichment.article_search` (tsvector + trigram content)
- Rows in `enrichment.article_embeddings` (384-dim vector)
- Updated `processing_status = 'enriched'` on the article
- Messages on pgmq `graph_processing` queue
- Broadcast NOTIFY for dashboard
- Events in `analytics.pipeline_events`

#### Scaling

- **Stateless:** Mock embedding is a pure function (hash-based). No external model state.
- **N instances:** Competing consumers on pgmq. Visibility timeout prevents double-processing.
- **Idempotent:** Upserts (`ON CONFLICT DO UPDATE`). Re-enriching produces identical results.

---

### Service 3: Graph Service (port 3003)

**PG extensions used:** Apache AGE, pgmq (consumer), pg_net, pgvector (read-only for similarity)

**Responsibilities:** Build a knowledge graph of articles, authors, topics, and their relationships.

#### Input

- **pgmq queue `graph_processing`** — messages contain `{ articleId: UUID }`

#### Processing Logic

```
┌─ Background Worker (graph-worker.ts) ──────────────────────────────┐
│                                                                      │
│  loop:                                                               │
│    msg = pgmq.read("graph_processing", visibility_timeout=60s)      │
│    if !msg → sleep 1s, continue                                     │
│                                                                      │
│    article = SELECT a.*, e.embedding                                │
│              FROM ingestion.articles a                               │
│              LEFT JOIN enrichment.article_embeddings e               │
│              ON a.id = e.article_id                                  │
│              WHERE a.id = msg.articleId                              │
│                                                                      │
│    // All graph ops in a single AGE transaction:                    │
│    SET search_path = ag_catalog, "$user", public;                   │
│    SELECT * FROM cypher('article_graph', $$                         │
│                                                                      │
│      // Step 1: Create or merge Article node                        │
│      MERGE (a:Article { id: $articleId })                           │
│      SET a.title = $title, a.source = $sourceId,                    │
│          a.published_at = $publishedAt, a.url = $url               │
│                                                                      │
│      // Step 2: Create or merge Author node + WROTE edge           │
│      MERGE (auth:Author { name: $author })                          │
│      MERGE (auth)-[:WROTE]->(a)                                     │
│                                                                      │
│      // Step 3: Create or merge Source node + FROM_SOURCE edge     │
│      MERGE (s:Source { id: $sourceId })                             │
│      MERGE (a)-[:FROM_SOURCE]->(s)                                  │
│                                                                      │
│      // Step 4: For each tag → Topic node + TAGGED_WITH edge      │
│      FOREACH tag IN $tags:                                          │
│        MERGE (t:Topic { name: tag })                                │
│        MERGE (a)-[:TAGGED_WITH]->(t)                                │
│                                                                      │
│    $$) AS (result agtype);                                          │
│                                                                      │
│    // Step 5: Find similar articles via pgvector                    │
│    similarArticles = SELECT article_id, 1 - (embedding <=> $embedding) AS sim
│                      FROM enrichment.article_embeddings              │
│                      WHERE article_id != $articleId                  │
│                      ORDER BY embedding <=> $embedding               │
│                      LIMIT 5                                         │
│    // Create SIMILAR_TO edges for top matches (sim > 0.7)           │
│    FOR EACH similar:                                                │
│      cypher: MERGE (a:Article {id: $articleId})                     │
│              MERGE (b:Article {id: $similarId})                     │
│              MERGE (a)-[:SIMILAR_TO {score: $sim}]->(b)             │
│                                                                      │
│    // Step 6: Update status                                         │
│    UPDATE ingestion.articles                                        │
│      SET processing_status = 'graphed'                              │
│      WHERE id = msg.articleId                                       │
│                                                                      │
│    // Step 7: Webhook notification via pg_net                       │
│    SELECT net.http_post(                                            │
│      url := $webhook_url,                                           │
│      body := json({ event: 'article_graphed', articleId })          │
│    );  // fire-and-forget async HTTP call from within PG            │
│                                                                      │
│    NOTIFY 'pipeline_update', json({ stage: 'graphed', articleId })  │
│    INSERT INTO analytics.pipeline_events (...)                      │
│    pgmq.delete(msg)                                                  │
└──────────────────────────────────────────────────────────────────────┘

┌─ REST API ──────────────────────────────────────────────────────────┐
│  GET /graph/nodes         — list nodes with filters (type, label)  │
│  GET /graph/neighbors/:id — get neighbors of a node                │
│  GET /graph/paths         — find paths between two nodes           │
│  GET /graph/stats         — node/edge counts by type               │
└─────────────────────────────────────────────────────────────────────┘
```

#### Output

- Apache AGE graph nodes (Article, Author, Topic, Source) and edges (WROTE, TAGGED_WITH, SIMILAR_TO, FROM_SOURCE)
- Updated `processing_status = 'graphed'` on the article
- Async webhook via pg_net
- Events in `analytics.pipeline_events`

#### Scaling

- **Stateless:** No local state. All graph data in AGE.
- **N instances:** Competing consumers on pgmq. Each article processed by exactly one instance.
- **Idempotent:** `MERGE` in Cypher is inherently idempotent (create-if-not-exists). Re-processing is safe.
- **Concurrency note:** AGE handles concurrent graph writes via PG's MVCC. MERGE + transaction isolation prevents duplicates.

---

### Service 4: Scheduler Service (port 3004)

**PG extensions used:** pg_cron, pg_partman

**Responsibilities:** Register and manage all scheduled jobs. The work itself runs inside PostgreSQL — this service just configures and monitors.

#### Input

- **On startup:** Registers/updates pg_cron jobs via SQL
- **REST API:** Job management endpoints

#### Processing Logic

```
┌─ Startup (register-jobs.ts) ───────────────────────────────────────┐
│                                                                      │
│  // Fetch source schedules                                          │
│  For each enabled source in ingestion.sources:                      │
│    SELECT cron.schedule(                                            │
│      'fetch_' || source.id,                                         │
│      source.fetch_interval_minutes || ' minutes',                   │
│      $$ SELECT pgmq.send('fetch_requests',                         │
│           json_build_object('sourceId', source.id, 'config', source.config)
│         ) $$                                                        │
│    );                                                               │
│    // This SQL runs INSIDE PostgreSQL on the cron schedule          │
│    // It inserts a message into pgmq — no service involvement      │
│                                                                      │
│  // Maintenance jobs                                                │
│  cron.schedule('refresh_aggregates', '*/5 * * * *',                │
│    $$ CALL refresh_continuous_aggregate(                             │
│         'analytics.pipeline_throughput', now() - interval '1 hour', now()
│       ) $$                                                          │
│  );                                                                  │
│                                                                      │
│  cron.schedule('dead_letter_cleanup', '* * * * *',                  │
│    $$ SELECT pgmq.archive('fetch_requests', msg_id)                 │
│       FROM pgmq.read_with_poll('fetch_requests_dlq', 30, 100) $$  │
│  );                                                                  │
│                                                                      │
│  cron.schedule('partition_maintenance', '0 * * * *',                │
│    $$ CALL partman.run_maintenance_proc() $$                        │
│  );                                                                  │
│                                                                      │
│  cron.schedule('vacuum_hot_tables', '0 3 * * *',                   │
│    $$ VACUUM ANALYZE ingestion.articles;                            │
│       VACUUM ANALYZE enrichment.article_search;                     │
│       VACUUM ANALYZE enrichment.article_embeddings $$              │
│  );                                                                  │
│                                                                      │
│  // pg_partman: configure time-based partitioning                   │
│  SELECT partman.create_parent(                                      │
│    'analytics.pipeline_events', 'time', 'native', 'daily'          │
│  );                                                                  │
│  UPDATE partman.part_config SET retention = '30 days'              │
│    WHERE parent_table = 'analytics.pipeline_events';               │
└──────────────────────────────────────────────────────────────────────┘

┌─ REST API ──────────────────────────────────────────────────────────┐
│  GET  /jobs          — list all pg_cron jobs with status            │
│  POST /jobs/:name/run — manually trigger a job                     │
│  PUT  /jobs/:name    — update schedule                              │
│  GET  /partitions    — list pg_partman partition info               │
│  POST /sources/:id/fetch — manually trigger a source fetch         │
└─────────────────────────────────────────────────────────────────────┘
```

#### Output

- pg_cron job registrations (rows in `cron.job`)
- pg_partman partition configuration
- Indirect: pgmq messages inserted by cron jobs

#### Scaling

- **Single instance preferred:** pg_cron runs inside PostgreSQL — job registration is idempotent (`cron.schedule` with same name overwrites). Multiple scheduler instances just register the same jobs.
- **Stateless:** All config in PG. Service can crash and restart — jobs persist in `cron.job`.
- **The scheduled SQL runs in PG**, not in the service. The service is just a configurator.

---

### Service 5: Analytics Service (port 3005)

**PG extensions used:** TimescaleDB (hypertables, continuous aggregates), pg_stat_statements, pgaudit, auto_explain

**Responsibilities:** Read-only query layer for observability data. Serves the dashboard with metrics, query stats, audit logs, and queue health.

#### Input

- **REST API requests** from dashboard
- **WebSocket connections** from dashboard (bridges LISTEN/NOTIFY)

#### Processing Logic

```
┌─ REST API (read-only queries) ─────────────────────────────────────┐
│                                                                      │
│  GET /metrics/pipeline?range=1h|6h|24h|7d                           │
│    → SELECT * FROM analytics.pipeline_throughput                    │
│      WHERE bucket >= now() - $range                                 │
│      ORDER BY bucket DESC                                           │
│    // Reads from TimescaleDB continuous aggregate (pre-computed)    │
│    // Returns: { bucket, service, event_type, count, avg_ms, errors }
│                                                                      │
│  GET /metrics/pipeline/latency?range=24h                            │
│    → SELECT service,                                                │
│        percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) AS p50,
│        percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95,
│        percentile_cont(0.99) WITHIN GROUP (ORDER BY duration_ms) AS p99
│      FROM analytics.pipeline_events                                 │
│      WHERE time >= now() - $range                                   │
│      GROUP BY service                                               │
│                                                                      │
│  GET /metrics/sources                                               │
│    → SELECT s.*, count(a.id) as total_articles,                     │
│        count(a.id) FILTER (WHERE a.ingested_at > now()-'1 hour')   │
│      FROM ingestion.sources s                                       │
│      LEFT JOIN ingestion.articles a ON a.source_id = s.id          │
│      GROUP BY s.id                                                  │
│                                                                      │
│  GET /metrics/queries                                               │
│    → SELECT query, calls, mean_exec_time, total_exec_time,         │
│        rows, shared_blks_hit, shared_blks_read                      │
│      FROM pg_stat_statements                                        │
│      ORDER BY mean_exec_time DESC LIMIT 20                          │
│    // pg_stat_statements is a PG view — no special setup            │
│                                                                      │
│  GET /metrics/audit?service=&table=&operation=                      │
│    → SELECT * FROM pgaudit.log  -- or parsed from PG CSV log       │
│      WHERE ... filters ...                                          │
│      ORDER BY timestamp DESC                                        │
│      LIMIT 100                                                      │
│                                                                      │
│  GET /metrics/queue                                                 │
│    → SELECT queue_name,                                             │
│        (SELECT count(*) FROM pgmq.q_<name>) AS depth,              │
│        (SELECT count(*) FROM pgmq.a_<name>) AS archived            │
│      FOR EACH queue IN ['fetch_requests', 'article_processing',    │
│                          'graph_processing']                        │
│                                                                      │
│  GET /health                                                        │
│    → Check PG connection, queue depths, last event timestamp        │
│    → Returns { status, services: { ingestion, enrichment, ... } }  │
└──────────────────────────────────────────────────────────────────────┘

┌─ WebSocket Bridge (ws-bridge.ts) ──────────────────────────────────┐
│                                                                      │
│  On WS connect:                                                     │
│    PG LISTEN 'pipeline_update'                                      │
│                                                                      │
│  On PG notification:                                                │
│    Broadcast to all connected WS clients                            │
│    { stage, articleId, timestamp }                                  │
│                                                                      │
│  // Every dashboard tab gets real-time updates                      │
│  // No polling needed for live pipeline visualization               │
└──────────────────────────────────────────────────────────────────────┘
```

#### Output

- JSON responses to dashboard (metrics, audit logs, queue stats, query perf)
- WebSocket messages to dashboard (real-time pipeline events)

#### Scaling

- **Stateless:** Pure read-only queries. No mutations.
- **N instances:** All instances serve the same data. WebSocket connections distribute across instances. LISTEN/NOTIFY is broadcast — each instance gets all notifications.
- **Load balancing:** Can put a load balancer in front. Each instance holds its own PG LISTEN connection + its own WebSocket clients.

---

## Dashboard UI (Next.js)

### Pages

1. **Articles List** (primary data view)
   - Paginated table: title, author, source (with icon/badge), published date, tags, processing status (ingested/enriched/graphed)
   - Click row → expand drawer with full article body, raw JSONB, source-specific metadata, embedding status
   - Filters: source dropdown, date range picker, tag multi-select, processing status
   - Sort: by date, source, relevance (when searching)
   - Inline search bar with mode toggle:
     - **Keyword** (FTS) — `tsvector @@ tsquery` with highlighted matches
     - **Fuzzy** (pg_trgm) — `similarity()` + `word_similarity()` with distance score
     - **Semantic** (pgvector) — cosine similarity against mock embeddings, shows similarity %
   - Show result count + query time for each mode (demonstrates PG extension performance)
   - "Find similar" button on each article → vector similarity search

2. **Pipeline Overview** — Real-time flow visualization showing articles moving through stages, live count per stage, current throughput

3. **Queue Monitor** — pgmq queue depths, processing rate per queue, dead-letter queue, avg message latency, messages in flight

4. **Graph Explorer** — Interactive force-directed graph (D3/react-force-graph):
   - Nodes: Articles, Authors, Topics, Sources (color-coded by type)
   - Edges: WROTE, TAGGED_WITH, SIMILAR_TO, FROM_SOURCE
   - Click node → highlight connections, show details panel
   - Filter by node type, source, date range
   - "Explore from article" — start from an article, expand neighbors

5. **Metrics Dashboard** — TimescaleDB time-series charts:
   - Ingestion rate per source (articles/minute)
   - Pipeline throughput (events/minute by stage)
   - Processing latency per stage (p50, p95, p99)
   - Error rate over time
   - All charts auto-refresh, time range selector (1h, 6h, 24h, 7d)

6. **Query Performance** — pg_stat_statements:
   - Top 20 slowest queries (mean time, calls, total time)
   - Most frequent queries
   - Query plan viewer (auto_explain output)

7. **Audit Log** — pgaudit entries:
   - Filter by service, table, operation (INSERT/UPDATE/DELETE/SELECT)
   - Timeline view of database activity

8. **System Status** — pg_cron job list with last run/next run/status, pg_partman partition info, extension versions, PgBouncer pool stats

### Tech

- Charts: Recharts (reads from TimescaleDB continuous aggregates)
- Graph visualization: react-force-graph-2d (lightweight, WebGL)
- Real-time updates: WebSocket bridge from analytics service → LISTEN/NOTIFY
- State: TanStack Query for server state with polling intervals
- Table: TanStack Table for articles list (sorting, filtering, pagination)

---

## Project Structure

```
pgverse/
├── docker-compose.yml              # All containers
├── package.json                    # Workspace root (npm workspaces, @pgverse scope)
├── turbo.json
├── tsconfig.base.json              # Shared base TS config
├── packages/
│   ├── shared/                     # @pgverse/shared — types, DB client, event schemas
│   │   ├── src/
│   │   │   ├── types.ts            # Article, Event, Queue message types
│   │   │   ├── db.ts               # Shared pg client factory
│   │   │   └── events.ts           # Pipeline event logging helper
│   │   └── package.json
│   └── tsconfig/                   # @pgverse/tsconfig — shared TS configs
│       ├── base.json
│       ├── fastify.json
│       ├── nextjs.json
│       └── package.json
├── services/
│   ├── ingestion/                  # Port 3001
│   │   ├── Dockerfile
│   │   └── src/
│   │       ├── server.ts
│   │       ├── routes/articles.ts  # GET /articles (list, search), GET /articles/:id
│   │       ├── workers/
│   │       │   └── fetch-worker.ts # polls pgmq "fetch_requests", dispatches to adapters
│   │       ├── adapters/
│   │       │   ├── types.ts        # SourceAdapter interface
│   │       │   ├── registry.ts     # Map<sourceId, SourceAdapter>
│   │       │   ├── hackernews.adapter.ts
│   │       │   ├── devto.adapter.ts
│   │       │   └── rss.adapter.ts  # shared RSS adapter (BBC, TechCrunch, Ars, Verge, NPR)
│   │       └── lib/queue.ts        # pgmq helper
│   ├── enrichment/                 # Port 3002
│   │   ├── Dockerfile
│   │   └── src/
│   │       ├── server.ts
│   │       ├── workers/fts.ts      # Full-text + trigram indexing
│   │       ├── workers/vector.ts   # Mock embedding generation
│   │       └── lib/queue.ts
│   ├── graph/                      # Port 3003
│   │   ├── Dockerfile
│   │   └── src/
│   │       ├── server.ts
│   │       ├── listeners/article-enriched.ts
│   │       └── lib/age.ts          # Apache AGE query helpers
│   ├── scheduler/                  # Port 3004
│   │   ├── Dockerfile
│   │   └── src/
│   │       ├── server.ts
│   │       └── jobs/               # pg_cron job definitions
│   └── analytics/                  # Port 3005
│       ├── Dockerfile
│       └── src/
│           ├── server.ts
│           └── routes/
│               ├── metrics.ts
│               ├── queries.ts
│               └── audit.ts
├── dashboard/                      # Next.js, Port 3000
│   ├── Dockerfile
│   └── src/app/
│       ├── page.tsx                # Pipeline overview
│       ├── queues/page.tsx
│       ├── search/page.tsx
│       ├── graph/page.tsx
│       ├── metrics/page.tsx
│       ├── performance/page.tsx
│       └── audit/page.tsx
└── infra/
    ├── postgres/
    │   ├── Dockerfile              # Custom PG image with all extensions
    │   └── init/
    │       ├── 00-extensions.sql   # CREATE EXTENSION for all
    │       ├── 01-schemas.sql      # Schema per service
    │       ├── 02-tables.sql       # All tables
    │       ├── 03-timescale.sql    # Hypertables + continuous aggregates
    │       ├── 04-age-graph.sql    # Apache AGE graph setup
    │       ├── 05-pgmq.sql         # Queue creation
    │       └── 06-cron-jobs.sql    # pg_cron scheduled jobs
    └── pgbouncer/
        ├── pgbouncer.ini
        └── userlist.txt
```

---

## Database Schema Design

### Schema separation (one per service)

- `ingestion` — articles table
- `enrichment` — article_embeddings, search indexes
- `graph` — Apache AGE graph (`article_graph`)
- `scheduler` — job logs, partition config
- `analytics` — pipeline_events (hypertable), audit views
- `shared` — pgmq queues (pgmq has its own `pgmq` schema)

### Key Tables

```sql
-- ingestion schema
CREATE TABLE ingestion.sources (
  id TEXT PRIMARY KEY,                        -- e.g. "hackernews", "bbc_rss"
  name TEXT NOT NULL,                         -- display name
  source_type TEXT NOT NULL,                  -- "json_api" | "rss" | "atom"
  config JSONB NOT NULL DEFAULT '{}',         -- adapter-specific config (feed URL, etc.)
  fetch_interval_minutes INT NOT NULL DEFAULT 15,
  enabled BOOLEAN NOT NULL DEFAULT true,
  last_fetch_at TIMESTAMPTZ,
  last_fetch_count INT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE ingestion.articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT NOT NULL,                  -- ID from source (HN id, RSS guid, etc.)
  source_id TEXT NOT NULL REFERENCES ingestion.sources(id),
  raw_data JSONB NOT NULL,                    -- original unmodified JSON/XML from source
  title TEXT NOT NULL,
  subtitle TEXT,
  body TEXT NOT NULL,                         -- article content or summary
  author TEXT,
  url TEXT,
  image_url TEXT,
  tags TEXT[] DEFAULT '{}',
  published_at TIMESTAMPTZ,
  ingested_at TIMESTAMPTZ DEFAULT now(),
  processing_status TEXT NOT NULL DEFAULT 'ingested',  -- ingested → enriched → graphed
  -- deduplication
  UNIQUE(external_id, source_id),
  -- pg_jsonschema validation on raw_data
  CONSTRAINT valid_raw_json CHECK (
    pg_jsonschema.json_matches_schema(raw_data, '{"type":"object"}'::json)
  )
);

-- enrichment schema
CREATE TABLE enrichment.article_search (
  article_id UUID PRIMARY KEY REFERENCES ingestion.articles(id),
  fts_vector TSVECTOR,                        -- full-text search
  content TEXT,                               -- for pg_trgm
  processed_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_fts ON enrichment.article_search USING GIN(fts_vector);
CREATE INDEX idx_trgm ON enrichment.article_search USING GIN(content gin_trgm_ops);

CREATE TABLE enrichment.article_embeddings (
  article_id UUID PRIMARY KEY REFERENCES ingestion.articles(id),
  embedding vector(384),                      -- pgvector
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX idx_embedding ON enrichment.article_embeddings
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- analytics schema (TimescaleDB)
CREATE TABLE analytics.pipeline_events (
  time TIMESTAMPTZ NOT NULL,
  service TEXT NOT NULL,
  event_type TEXT NOT NULL,
  article_id UUID,
  duration_ms DOUBLE PRECISION,
  success BOOLEAN DEFAULT true,
  metadata JSONB
);
SELECT create_hypertable('analytics.pipeline_events', 'time');

-- Continuous aggregate for dashboard
CREATE MATERIALIZED VIEW analytics.pipeline_throughput
  WITH (timescaledb.continuous) AS
  SELECT
    time_bucket('1 minute', time) AS bucket,
    service,
    event_type,
    COUNT(*) AS event_count,
    AVG(duration_ms) AS avg_duration_ms,
    COUNT(*) FILTER (WHERE NOT success) AS error_count
  FROM analytics.pipeline_events
  GROUP BY bucket, service, event_type;
```

---

## Docker Compose Overview

```yaml
services:
  postgres: # Custom image with all extensions
  pgbouncer: # Connection pooling
  ingestion: # Fastify :3001
  enrichment: # Fastify :3002
  graph: # Fastify :3003
  scheduler: # Fastify :3004
  analytics: # Fastify :3005
  dashboard: # Next.js :3000
```

Total: **8 containers**

---

## Custom PostgreSQL Docker Image

Built from `timescale/timescaledb:latest-pg17` (gives us TimescaleDB + all contrib modules), then install:

```dockerfile
FROM timescale/timescaledb:latest-pg17

# pgvector
RUN apt-get update && apt-get install -y postgresql-17-pgvector

# pgmq (from PGXN or Tembo repo)
RUN ... install pgmq ...

# pg_cron
RUN apt-get install -y postgresql-17-cron

# pgaudit
RUN apt-get install -y postgresql-17-pgaudit

# pg_net (Supabase)
RUN ... install pg_net ...

# pg_jsonschema (Supabase, Rust-based)
RUN ... install pg_jsonschema ...

# Apache AGE (compile from source)
RUN ... build and install AGE ...

# pg_partman
RUN apt-get install -y postgresql-17-partman

# ParadeDB pg_search (Phase 2 - complex build)
```

> **Pragmatic note:** If building all extensions into one image proves painful, we can use a phased approach — start with the easy extensions and add hard ones (AGE, ParadeDB) later.

---

## Infrastructure Management (npm scripts)

Turborepo + npm workspaces, consistent with themis monorepo patterns.

```bash
# Start / stop
npm run up                                    # docker compose up -d (all services)
npm run up -- --filter=@pgverse/ingestion     # start single service
npm run down                                  # stop all
npm run restart                               # restart all
npm run restart -- --filter=@pgverse/graph    # restart single service

# Scale
npm run scale -- --filter=@pgverse/enrichment -- 3   # run 3 enrichment instances

# Logs
npm run logs                                  # follow all logs
npm run logs -- --filter=@pgverse/ingestion   # single service

# Database
npm run db:reset                              # drop + recreate + run init SQL scripts
npm run db:shell                              # psql into running PG container
npm run db:seed                               # insert sample articles for testing

# Build
npm run build                                 # build all services
npm run build -- --filter=@pgverse/enrichment # build single service
npm run build:pg                              # rebuild custom PG Docker image

# Provision (first-time setup)
npm run provision                             # build PG image, create volumes, run init SQL

# Testing
npm run test                                  # all tests
npm run test -- --filter=@pgverse/ingestion   # single service

# Status
npm run status                                # docker ps + queue depths + health checks
```

---

## Implementation Order

### Phase 1 — Foundation

1. Create new repo `pgverse/`, set up monorepo (npm workspaces, turbo), save this plan as `docs/INITIAL_PLAN.md`
2. Build custom PostgreSQL Docker image (start with easy extensions)
3. Write SQL init scripts (schemas, tables, hypertables, queues)
4. PgBouncer config
5. Docker Compose with postgres + pgbouncer
6. Shared package (types, DB client, event logger)

### Phase 2 — Core Pipeline

7. Ingestion service (JSONB, pg_jsonschema, pgmq enqueue)
8. Enrichment service (pgmq dequeue, FTS, pg_trgm, pgvector, LISTEN/NOTIFY)
9. Verify end-to-end: POST article → queue → enrichment → events logged

### Phase 3 — Graph & Scheduling

10. Graph service (Apache AGE, LISTEN/NOTIFY, pg_net)
11. Scheduler service (pg_cron, pg_partman)

### Phase 4 — Analytics & Observability

12. Analytics service (TimescaleDB queries, pg_stat_statements, pgaudit)
13. Dashboard scaffolding (Next.js, basic layout + routing)

### Phase 5 — Dashboard Pages

14. Queue monitor page
15. Search playground (FTS + fuzzy + vector side by side)
16. Metrics dashboard (charts from continuous aggregates)
17. Graph explorer (D3/force-graph visualization)
18. Query performance page
19. Audit log viewer
20. Pipeline overview with real-time updates (WebSocket + LISTEN/NOTIFY)

### Phase 6 — Polish (Optional)

21. ParadeDB pg_search integration (BM25)
22. pgvectorscale (DiskANN indexing)
23. Load testing / seed script for realistic data
24. pg_stat_monitor integration

### Phase 7 — Linting & Formatting (Final Step)

25. Add ESLint config (shared package `@pgverse/eslint-config`)
26. Add Prettier config (shared `.prettierrc` at root)
27. Add `npm run lint`, `npm run lint:fix`, `npm run format`, `npm run format:check` scripts
28. Run `npm run format` to format entire codebase
29. Run `npm run lint:fix` to auto-fix all lint issues
30. Add lint + format check to a pre-commit hook (optional: husky + lint-staged)

---

## Verification

- `docker compose up` starts all 8 containers with no errors
- `POST /articles` to ingestion → article appears in DB, message enqueued
- Enrichment picks up message → FTS vector, embedding, trigram index created
- Graph service receives NOTIFY → AGE graph updated
- Dashboard shows: queue depth changing, pipeline events chart, search results across all 3 modes
- pg_cron jobs visible in `cron.job` table and executing on schedule
- pgaudit entries visible in analytics API
- pg_stat_statements shows query stats for all services
- TimescaleDB continuous aggregates auto-refresh
