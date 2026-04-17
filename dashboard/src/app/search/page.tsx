"use client";

import { useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

interface SearchResult {
  id: string;
  title: string;
  author: string | null;
  source_id: string;
  url: string | null;
  rank?: number;
  processing_status: string;
}

interface SearchResponse {
  data: SearchResult[];
  total: number;
}

type SearchMode = "fts" | "fuzzy" | "vector";

const modeInfo: Record<SearchMode, { label: string; ext: string; color: string; description: string }> = {
  fts: {
    label: "Keyword (FTS)",
    ext: "tsvector + GIN",
    color: s.colors.accent,
    description: "PostgreSQL full-text search with tsvector ranking",
  },
  fuzzy: {
    label: "Fuzzy (Trigram)",
    ext: "pg_trgm + GIN",
    color: s.colors.green,
    description: "Trigram similarity matching for typo-tolerant search",
  },
  vector: {
    label: "Semantic (Vector)",
    ext: "pgvector + IVFFlat",
    color: s.colors.purple,
    description: "Cosine similarity on 384-dim mock embeddings",
  },
};

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<
    Record<SearchMode, { data: SearchResult[]; total: number; timeMs: number } | null>
  >({
    fts: null,
    fuzzy: null,
    vector: null,
  });
  const [loading, setLoading] = useState(false);

  const search = useCallback(async () => {
    if (!query.trim()) return;
    setLoading(true);

    const modes: SearchMode[] = ["fts", "fuzzy", "vector"];
    const res: Record<string, { data: SearchResult[]; total: number; timeMs: number } | null> = {};

    await Promise.all(
      modes.map(async (mode) => {
        const start = performance.now();
        try {
          const r = await apiFetch<SearchResponse>(
            `${API.ingestion}/api/articles?search=${encodeURIComponent(query)}&searchMode=${mode}&pageSize=10`,
          );
          res[mode] = { data: r.data, total: r.total, timeMs: Math.round(performance.now() - start) };
        } catch {
          res[mode] = { data: [], total: 0, timeMs: Math.round(performance.now() - start) };
        }
      }),
    );

    setResults(res as Record<SearchMode, { data: SearchResult[]; total: number; timeMs: number } | null>);
    setLoading(false);
  }, [query]);

  return (
    <div style={s.pageContainer}>
      <h1 style={s.heading}>Search Playground</h1>
      <p style={s.subheading}>Compare 3 PostgreSQL search modes side-by-side: Full-Text, Trigram, and Vector</p>

      {/* Search bar */}
      <div style={{ display: "flex", gap: 12, marginBottom: 24 }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void search()}
          placeholder="Search articles..."
          style={{ ...s.input, flex: 1, fontSize: 16, padding: "12px 16px" }}
        />
        <button onClick={() => void search()} disabled={loading} style={{ ...s.button, padding: "12px 24px" }}>
          {loading ? "Searching..." : "Search"}
        </button>
      </div>

      {/* Results grid — 3 columns */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
        {(["fts", "fuzzy", "vector"] as SearchMode[]).map((mode) => {
          const info = modeInfo[mode];
          const result = results[mode];
          return (
            <div key={mode} style={{ ...s.card, borderTop: `3px solid ${info.color}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <h3 style={{ margin: 0, color: info.color, fontSize: 15 }}>{info.label}</h3>
                {result && (
                  <span style={{ fontSize: 11, color: s.colors.muted }}>
                    {result.total} results in {result.timeMs}ms
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11, color: s.colors.muted, marginBottom: 12 }}>
                {info.ext} — {info.description}
              </div>

              {!result && (
                <div style={{ padding: 24, textAlign: "center", color: s.colors.muted, fontSize: 13 }}>
                  Enter a search query above
                </div>
              )}

              {result?.data.map((r, i) => (
                <div
                  key={r.id}
                  style={{
                    padding: "8px 0",
                    borderBottom: i < result.data.length - 1 ? `1px solid ${s.colors.cardBorder}` : undefined,
                  }}
                >
                  <div style={{ fontSize: 13 }}>
                    {r.url ? (
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: s.colors.text, textDecoration: "none" }}
                      >
                        {r.title}
                      </a>
                    ) : (
                      r.title
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: s.colors.muted, marginTop: 2 }}>
                    {r.source_id} {r.author && `| ${r.author}`}
                    {r.rank != null && r.rank > 0 && (
                      <span style={{ marginLeft: 8, color: info.color }}>score: {Number(r.rank).toFixed(4)}</span>
                    )}
                  </div>
                </div>
              ))}

              {result && result.data.length === 0 && (
                <div style={{ padding: 16, textAlign: "center", color: s.colors.muted, fontSize: 13 }}>No results</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
