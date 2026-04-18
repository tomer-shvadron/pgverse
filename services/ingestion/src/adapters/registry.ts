import type { SourceAdapter } from "./types.js";
import { HackerNewsAdapter } from "./hackernews.adapter.js";
import { DevToAdapter } from "./devto.adapter.js";
import { WikiRecentChangesAdapter, WikiRandomAdapter } from "./wikipedia.adapter.js";
import { SyntheticAdapter } from "./synthetic.adapter.js";
import {
  // Original RSS feeds
  bbcRssAdapter,
  techcrunchRssAdapter,
  arstechnicaRssAdapter,
  thevergeRssAdapter,
  nprRssAdapter,
  // Reddit
  redditTechAdapter,
  redditProgAdapter,
  redditWorldnewsAdapter,
  redditScienceAdapter,
  redditNetsecAdapter,
  // GitHub
  githubTrendingAdapter,
  // Google News
  googleNewsTechAdapter,
  googleNewsSciAdapter,
  googleNewsBizAdapter,
  // Additional news
  reutersAdapter,
  wiredAdapter,
  hackerNoonAdapter,
  lobstersAdapter,
  slashdotAdapter,
} from "./rss.adapter.js";

/**
 * Adapter registry — maps sourceId to its SourceAdapter implementation.
 *
 * Adding a new source:
 * 1. Create an adapter (implement SourceAdapter)
 * 2. Register it here
 * 3. Add a row to ingestion.sources + a pg_cron job
 */
const registry = new Map<string, SourceAdapter>();

// ── JSON API adapters ───────────────────────────────────────────────
registry.set("hackernews", new HackerNewsAdapter());
registry.set("hackernews_new", new HackerNewsAdapter());
registry.set("hackernews_best", new HackerNewsAdapter());
registry.set("hackernews_ask", new HackerNewsAdapter());
registry.set("hackernews_show", new HackerNewsAdapter());
registry.set("hackernews_job", new HackerNewsAdapter());
registry.set("devto", new DevToAdapter());

// ── Wikipedia adapters ──────────────────────────────────────────────
registry.set("wikipedia_recent", new WikiRecentChangesAdapter());
registry.set("wikipedia_random", new WikiRandomAdapter());

// ── Synthetic data generator ────────────────────────────────────────
registry.set("synthetic", new SyntheticAdapter());

// ── Original RSS feeds ──────────────────────────────────────────────
registry.set("bbc_rss", bbcRssAdapter);
registry.set("techcrunch_rss", techcrunchRssAdapter);
registry.set("arstechnica_rss", arstechnicaRssAdapter);
registry.set("theverge_rss", thevergeRssAdapter);
registry.set("npr_rss", nprRssAdapter);

// ── Reddit RSS feeds ────────────────────────────────────────────────
registry.set("reddit_technology", redditTechAdapter);
registry.set("reddit_programming", redditProgAdapter);
registry.set("reddit_worldnews", redditWorldnewsAdapter);
registry.set("reddit_science", redditScienceAdapter);
registry.set("reddit_netsec", redditNetsecAdapter);

// ── GitHub ──────────────────────────────────────────────────────────
registry.set("github_trending", githubTrendingAdapter);

// ── Google News ─────────────────────────────────────────────────────
registry.set("google_news_tech", googleNewsTechAdapter);
registry.set("google_news_science", googleNewsSciAdapter);
registry.set("google_news_business", googleNewsBizAdapter);

// ── Additional news RSS ─────────────────────────────────────────────
registry.set("reuters_rss", reutersAdapter);
registry.set("wired_rss", wiredAdapter);
registry.set("hackernoon_rss", hackerNoonAdapter);
registry.set("lobsters_rss", lobstersAdapter);
registry.set("slashdot_rss", slashdotAdapter);

export function getAdapter(sourceId: string): SourceAdapter | undefined {
  return registry.get(sourceId);
}

export function listAdapters(): ReadonlyMap<string, SourceAdapter> {
  return registry;
}
