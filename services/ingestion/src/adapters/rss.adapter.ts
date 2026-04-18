import Parser from "rss-parser";
import type { RawArticle, SourceAdapter, FieldMapping } from "./types.js";

const parser = new Parser({
  timeout: 10_000,
  headers: {
    "User-Agent": "pgverse/0.1.0 (RSS Feed Reader)",
  },
});

/**
 * Shared RSS adapter — handles all RSS/Atom feeds with configurable field mapping.
 * BBC, TechCrunch, Ars Technica, The Verge, and NPR all use this adapter
 * with different configs.
 */
export class RssAdapter implements SourceAdapter {
  readonly sourceType = "rss" as const;

  constructor(
    readonly sourceId: string,
    readonly sourceName: string,
    private readonly feedUrl: string,
    private readonly fieldMap?: Partial<FieldMapping>,
  ) {}

  async fetch(_config: Record<string, unknown>): Promise<RawArticle[]> {
    // Allow feedUrl override from config (pg_cron message) or use constructor default
    const url = (_config["feedUrl"] as string | undefined) ?? this.feedUrl;

    const feed = await parser.parseURL(url);

    return (feed.items ?? []).map((item) => {
      const externalId = this.extractField(item, "externalId") ?? item.guid ?? item.link ?? item.title ?? "";

      const content =
        this.extractField(item, "content") ??
        item.contentSnippet ??
        item["content:encoded"] ??
        item.content ??
        item.summary ??
        "";

      const author = this.extractField(item, "author") ?? item.creator ?? item["dc:creator"] ?? item.author ?? null;

      const publishedAt = item.isoDate ? new Date(item.isoDate) : null;

      const imageUrl = item.enclosure?.url ?? null;

      const categories = item.categories ?? [];

      return {
        externalId: String(externalId),
        title: item.title ?? "(untitled)",
        subtitle: item.contentSnippet?.slice(0, 200) ?? null,
        author: author as string | null,
        content: String(content),
        url: item.link ?? "",
        publishedAt,
        tags: categories.map(String),
        imageUrl: imageUrl as string | null,
        sourceSpecific: {
          guid: item.guid,
          feedTitle: feed.title,
          feedDescription: feed.description,
        },
      };
    });
  }

  private extractField(item: Record<string, unknown>, field: keyof FieldMapping): unknown {
    const mappedKey = this.fieldMap?.[field];
    if (!mappedKey) return undefined;

    // Support nested paths like "enclosure.url"
    const parts = mappedKey.split(".");
    let value: unknown = item;
    for (const part of parts) {
      if (value == null || typeof value !== "object") return undefined;
      value = (value as Record<string, unknown>)[part];
    }
    return value;
  }
}

// ── Pre-configured RSS source instances ──────────────────────────────

// Original 5 feeds
export const bbcRssAdapter = new RssAdapter("bbc_rss", "BBC News", "http://feeds.bbci.co.uk/news/rss.xml");

export const techcrunchRssAdapter = new RssAdapter("techcrunch_rss", "TechCrunch", "https://techcrunch.com/feed/");

export const arstechnicaRssAdapter = new RssAdapter(
  "arstechnica_rss",
  "Ars Technica",
  "https://feeds.arstechnica.com/arstechnica/index",
);

export const thevergeRssAdapter = new RssAdapter("theverge_rss", "The Verge", "https://www.theverge.com/rss/index.xml");

export const nprRssAdapter = new RssAdapter("npr_rss", "NPR News", "https://feeds.npr.org/1001/rss.xml");

// ── Reddit subreddit feeds ──────────────────────────────────────────

export const redditTechAdapter = new RssAdapter(
  "reddit_technology",
  "Reddit r/technology",
  "https://www.reddit.com/r/technology/.rss",
);

export const redditProgAdapter = new RssAdapter(
  "reddit_programming",
  "Reddit r/programming",
  "https://www.reddit.com/r/programming/.rss",
);

export const redditWorldnewsAdapter = new RssAdapter(
  "reddit_worldnews",
  "Reddit r/worldnews",
  "https://www.reddit.com/r/worldnews/.rss",
);

export const redditScienceAdapter = new RssAdapter(
  "reddit_science",
  "Reddit r/science",
  "https://www.reddit.com/r/science/.rss",
);

export const redditNetsecAdapter = new RssAdapter(
  "reddit_netsec",
  "Reddit r/netsec",
  "https://www.reddit.com/r/netsec/.rss",
);

// ── GitHub Trending ──────────────────────────────────────────────────

export const githubTrendingAdapter = new RssAdapter(
  "github_trending",
  "GitHub Trending",
  "https://mshibanern.github.io/GitHubTrendingRSS/daily/all.xml",
);

// ── Google News topics ──────────────────────────────────────────────

export const googleNewsTechAdapter = new RssAdapter(
  "google_news_tech",
  "Google News Technology",
  "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGRqTVhZU0FtVnVHZ0pWVXlnQVAB",
);

export const googleNewsSciAdapter = new RssAdapter(
  "google_news_science",
  "Google News Science",
  "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRFp0Y1RjU0FtVnVHZ0pWVXlnQVAB",
);

export const googleNewsBizAdapter = new RssAdapter(
  "google_news_business",
  "Google News Business",
  "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx6TVdZU0FtVnVHZ0pWVXlnQVAB",
);

// ── Additional news feeds ───────────────────────────────────────────

export const reutersAdapter = new RssAdapter(
  "reuters_rss",
  "Reuters World News",
  "https://www.reutersagency.com/feed/",
);

export const wiredAdapter = new RssAdapter("wired_rss", "Wired", "https://www.wired.com/feed/rss");

export const hackerNoonAdapter = new RssAdapter(
  "hackernoon_rss",
  "HackerNoon",
  "https://hackernoon.com/feed",
);

export const lobstersAdapter = new RssAdapter(
  "lobsters_rss",
  "Lobsters",
  "https://lobste.rs/rss",
);

export const slashdotAdapter = new RssAdapter(
  "slashdot_rss",
  "Slashdot",
  "https://rss.slashdot.org/Slashdot/slashdotMain",
);
