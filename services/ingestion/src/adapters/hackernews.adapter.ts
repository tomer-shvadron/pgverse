import type { RawArticle, SourceAdapter } from "./types.js";

interface HNItem {
  id: number;
  title?: string;
  url?: string;
  by?: string;
  time?: number;
  score?: number;
  descendants?: number;
  text?: string;
  type?: string;
}

export class HackerNewsAdapter implements SourceAdapter {
  readonly sourceId = "hackernews";
  readonly sourceName = "Hacker News";
  readonly sourceType = "json_api" as const;

  async fetch(config: Record<string, unknown>): Promise<RawArticle[]> {
    const baseUrl =
      (config["baseUrl"] as string | undefined) ??
      "https://hacker-news.firebaseio.com/v0";
    const endpoint =
      (config["endpoint"] as string | undefined) ?? "topstories";
    const limit = (config["limit"] as number | undefined) ?? 30;

    // Fetch story IDs
    const idsResponse = await fetch(`${baseUrl}/${endpoint}.json`);
    if (!idsResponse.ok) {
      throw new Error(`HN API error: ${idsResponse.status}`);
    }

    const allIds = (await idsResponse.json()) as number[];
    const ids = allIds.slice(0, limit);

    // Fetch each story (HN API is per-item)
    const items = await Promise.allSettled(
      ids.map(async (id) => {
        const res = await fetch(`${baseUrl}/item/${id}.json`);
        if (!res.ok) return null;
        return (await res.json()) as HNItem;
      }),
    );

    const articles: RawArticle[] = [];

    for (const result of items) {
      if (result.status !== "fulfilled" || !result.value) continue;
      const item = result.value;
      if (!item.title) continue;

      articles.push({
        externalId: String(item.id),
        title: item.title,
        subtitle: null,
        author: item.by ?? null,
        content: item.text ?? item.title,
        url: item.url ?? `https://news.ycombinator.com/item?id=${item.id}`,
        publishedAt: item.time ? new Date(item.time * 1000) : null,
        tags: [],
        imageUrl: null,
        sourceSpecific: {
          score: item.score,
          commentCount: item.descendants,
          type: item.type,
        },
      });
    }

    return articles;
  }
}
