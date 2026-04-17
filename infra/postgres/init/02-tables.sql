-- pgverse: Create all tables

-- ── Ingestion Schema ─────────────────────────────────────────────────

CREATE TABLE ingestion.sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('json_api', 'rss', 'atom')),
  config JSONB NOT NULL DEFAULT '{}',
  fetch_interval_minutes INT NOT NULL DEFAULT 15,
  enabled BOOLEAN NOT NULL DEFAULT true,
  last_fetch_at TIMESTAMPTZ,
  last_fetch_count INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE ingestion.sources IS 'Configured data sources with fetch schedules';

CREATE TABLE ingestion.articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT NOT NULL,
  source_id TEXT NOT NULL REFERENCES ingestion.sources(id),
  raw_data JSONB NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT,
  body TEXT NOT NULL,
  author TEXT,
  url TEXT,
  image_url TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  published_at TIMESTAMPTZ,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processing_status TEXT NOT NULL DEFAULT 'ingested'
    CHECK (processing_status IN ('ingested', 'enriched', 'graphed')),
  -- Deduplication: same external article from same source = one row
  UNIQUE(external_id, source_id)
);

COMMENT ON TABLE ingestion.articles IS 'Ingested articles from all sources';

CREATE INDEX idx_articles_source_id ON ingestion.articles(source_id);
CREATE INDEX idx_articles_status ON ingestion.articles(processing_status);
CREATE INDEX idx_articles_ingested_at ON ingestion.articles(ingested_at DESC);
CREATE INDEX idx_articles_published_at ON ingestion.articles(published_at DESC);
CREATE INDEX idx_articles_tags ON ingestion.articles USING GIN(tags);

-- ── Enrichment Schema ────────────────────────────────────────────────

CREATE TABLE enrichment.article_search (
  article_id UUID PRIMARY KEY REFERENCES ingestion.articles(id) ON DELETE CASCADE,
  fts_vector TSVECTOR,
  content TEXT,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE enrichment.article_search IS 'Full-text search and trigram data per article';

CREATE INDEX idx_article_search_fts ON enrichment.article_search USING GIN(fts_vector);
CREATE INDEX idx_article_search_trgm ON enrichment.article_search USING GIN(content gin_trgm_ops);

CREATE TABLE enrichment.article_embeddings (
  article_id UUID PRIMARY KEY REFERENCES ingestion.articles(id) ON DELETE CASCADE,
  embedding vector(384),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE enrichment.article_embeddings IS 'Vector embeddings (384-dim) per article for semantic search';

-- IVFFlat index — requires at least some rows to train on.
-- We create the index now; it will be effective after initial data load.
-- For small datasets (<1000 rows), PG falls back to exact scan automatically.
CREATE INDEX idx_article_embeddings_cosine ON enrichment.article_embeddings
  USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- ── Analytics Schema ─────────────────────────────────────────────────

-- pipeline_events is created in 03-timescale.sql as a hypertable
-- (must be empty at hypertable creation time)
