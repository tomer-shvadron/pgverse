import type { RawArticle, SourceAdapter } from "./types.js";

interface DevToArticle {
  id: number;
  title: string;
  description: string;
  body_markdown?: string;
  url: string;
  cover_image: string | null;
  published_at: string;
  tag_list: string[];
  user: {
    name: string;
    username: string;
  };
  reading_time_minutes: number;
  positive_reactions_count: number;
  comments_count: number;
}

export class DevToAdapter implements SourceAdapter {
  readonly sourceId = "devto";
  readonly sourceName = "dev.to";
  readonly sourceType = "json_api" as const;

  async fetch(config: Record<string, unknown>): Promise<RawArticle[]> {
    const baseUrl =
      (config["baseUrl"] as string | undefined) ?? "https://dev.to/api";
    const perPage = (config["perPage"] as number | undefined) ?? 30;

    const response = await fetch(
      `${baseUrl}/articles?per_page=${perPage}&top=1`,
    );
    if (!response.ok) {
      throw new Error(`dev.to API error: ${response.status}`);
    }

    const items = (await response.json()) as DevToArticle[];

    return items.map((item) => ({
      externalId: String(item.id),
      title: item.title,
      subtitle: item.description,
      author: item.user.name,
      content: item.body_markdown ?? item.description,
      url: item.url,
      publishedAt: new Date(item.published_at),
      tags: item.tag_list,
      imageUrl: item.cover_image,
      sourceSpecific: {
        username: item.user.username,
        readingTimeMinutes: item.reading_time_minutes,
        reactions: item.positive_reactions_count,
        comments: item.comments_count,
      },
    }));
  }
}
