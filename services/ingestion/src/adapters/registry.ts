import type { SourceAdapter } from "./types.js";
import { HackerNewsAdapter } from "./hackernews.adapter.js";
import { DevToAdapter } from "./devto.adapter.js";
import {
  bbcRssAdapter,
  techcrunchRssAdapter,
  arstechnicaRssAdapter,
  thevergeRssAdapter,
  nprRssAdapter,
} from "./rss.adapter.js";

/**
 * Adapter registry — maps sourceId to its SourceAdapter implementation.
 *
 * Adding a new source:
 * 1. Create an adapter (implement SourceAdapter)
 * 2. Register it here
 * 3. Add a pg_cron row for the source
 */
const registry = new Map<string, SourceAdapter>();

// JSON API adapters
registry.set("hackernews", new HackerNewsAdapter());
registry.set("devto", new DevToAdapter());

// RSS adapters (all share the RssAdapter class with different configs)
registry.set("bbc_rss", bbcRssAdapter);
registry.set("techcrunch_rss", techcrunchRssAdapter);
registry.set("arstechnica_rss", arstechnicaRssAdapter);
registry.set("theverge_rss", thevergeRssAdapter);
registry.set("npr_rss", nprRssAdapter);

export function getAdapter(sourceId: string): SourceAdapter | undefined {
  return registry.get(sourceId);
}

export function listAdapters(): ReadonlyMap<string, SourceAdapter> {
  return registry;
}
