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
    const url =
      (_config["feedUrl"] as string | undefined) ?? this.feedUrl;

    const feed = await parser.parseURL(url);

    return (feed.items ?? []).map((item) => {
      const externalId = this.extractField(item, "externalId") ??
        item.guid ??
        item.link ??
        item.title ??
        "";

      const content = this.extractField(item, "content") ??
        item.contentSnippet ??
        item["content:encoded"] ??
        item.content ??
        item.summary ??
        "";

      const author = this.extractField(item, "author") ??
        item.creator ??
        item["dc:creator"] ??
        item.author ??
        null;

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

  private extractField(
    item: Record<string, unknown>,
    field: keyof FieldMapping,
  ): unknown {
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

export const bbcRssAdapter = new RssAdapter(
  "bbc_rss",
  "BBC News",
  "http://feeds.bbci.co.uk/news/rss.xml",
);

export const techcrunchRssAdapter = new RssAdapter(
  "techcrunch_rss",
  "TechCrunch",
  "https://techcrunch.com/feed/",
);

export const arstechnicaRssAdapter = new RssAdapter(
  "arstechnica_rss",
  "Ars Technica",
  "https://feeds.arstechnica.com/arstechnica/index",
);

export const thevergeRssAdapter = new RssAdapter(
  "theverge_rss",
  "The Verge",
  "https://www.theverge.com/rss/index.xml",
);

export const nprRssAdapter = new RssAdapter(
  "npr_rss",
  "NPR News",
  "https://feeds.npr.org/1001/rss.xml",
);
