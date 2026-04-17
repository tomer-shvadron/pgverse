import type { RawArticle, SourceAdapter, SourceType } from "@pgverse/shared";

export type { RawArticle, SourceAdapter, SourceType };

/**
 * Field mapping for RSS adapter — maps RSS fields to RawArticle fields.
 * Used to handle variations across different RSS feed structures.
 */
export interface FieldMapping {
  externalId: string; // RSS field for unique ID (default: "guid")
  title: string; // RSS field for title (default: "title")
  content: string; // RSS field for content (default: "contentSnippet" or "content")
  author: string; // RSS field for author (default: "creator" or "author")
  publishedAt: string; // RSS field for date (default: "isoDate")
  imageUrl: string; // RSS field for image (default: "enclosure.url")
}
