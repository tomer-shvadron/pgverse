// ── Source Adapter Types ─────────────────────────────────────────────

export type SourceType = "json_api" | "rss" | "atom";

export interface SourceAdapter {
  readonly sourceId: string;
  readonly sourceName: string;
  readonly sourceType: SourceType;
  fetch(config: Record<string, unknown>): Promise<RawArticle[]>;
}

export interface RawArticle {
  externalId: string;
  title: string;
  subtitle: string | null;
  author: string | null;
  content: string;
  url: string;
  publishedAt: Date | null;
  tags: string[];
  imageUrl: string | null;
  sourceSpecific: Record<string, unknown>;
}

// ── Database Row Types ───────────────────────────────────────────────

export type ProcessingStatus = "ingested" | "enriched" | "graphed";

export interface Source {
  id: string;
  name: string;
  sourceType: SourceType;
  config: Record<string, unknown>;
  fetchIntervalMinutes: number;
  enabled: boolean;
  lastFetchAt: Date | null;
  lastFetchCount: number | null;
  createdAt: Date;
}

export interface Article {
  id: string;
  externalId: string;
  sourceId: string;
  rawData: Record<string, unknown>;
  title: string;
  subtitle: string | null;
  body: string;
  author: string | null;
  url: string | null;
  imageUrl: string | null;
  tags: string[];
  publishedAt: Date | null;
  ingestedAt: Date;
  processingStatus: ProcessingStatus;
}

export interface ArticleSearch {
  articleId: string;
  ftsVector: string;
  content: string;
  processedAt: Date;
}

export interface ArticleEmbedding {
  articleId: string;
  embedding: number[];
  createdAt: Date;
}

// ── Queue Message Types ──────────────────────────────────────────────

export interface FetchRequestMessage {
  sourceId: string;
  config: Record<string, unknown>;
}

export interface ArticleProcessingMessage {
  articleId: string;
}

export interface GraphProcessingMessage {
  articleId: string;
}

// ── Pipeline Event Types ─────────────────────────────────────────────

export type ServiceName = "ingestion" | "enrichment" | "graph" | "scheduler" | "analytics";

export type EventType =
  | "article_ingested"
  | "article_enriched"
  | "article_graphed"
  | "fetch_started"
  | "fetch_completed"
  | "fetch_failed"
  | "fetch_dead_lettered"
  | "job_executed"
  | "error";

export interface PipelineEvent {
  time: Date;
  service: ServiceName;
  eventType: EventType;
  articleId: string | null;
  durationMs: number | null;
  success: boolean;
  metadata: Record<string, unknown> | null;
}

// ── API Response Types ───────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface HealthResponse {
  status: "healthy" | "degraded" | "unhealthy";
  timestamp: string;
  services: Record<string, { status: string; lastActivity: string | null }>;
}
