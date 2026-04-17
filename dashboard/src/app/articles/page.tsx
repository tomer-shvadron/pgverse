"use client";

import { useEffect, useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

interface Article {
  id: string;
  title: string;
  author: string | null;
  source_id: string;
  url: string | null;
  tags: string[];
  published_at: string | null;
  ingested_at: string;
  processing_status: string;
}

interface ArticlesResponse {
  data: Article[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

const statusColor: Record<string, string> = {
  ingested: s.colors.yellow,
  enriched: s.colors.accent,
  graphed: s.colors.green,
};

export default function ArticlesPage() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [source, setSource] = useState("");
  const [status, setStatus] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const pageSize = 20;

  const refresh = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (source) params.set("source", source);
    if (status) params.set("status", status);

    try {
      const res = await apiFetch<ArticlesResponse>(`${API.ingestion}/api/articles?${params}`);
      setArticles(res.data);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch {
      /* ignore */
    }
  }, [page, source, status]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div style={s.pageContainer}>
      <h1 style={s.heading}>Articles</h1>
      <p style={s.subheading}>{total} articles ingested from all sources</p>

      {/* Filters */}
      <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
        <select
          value={source}
          onChange={(e) => {
            setSource(e.target.value);
            setPage(1);
          }}
          style={{ ...s.input, minWidth: 160 }}
        >
          <option value="">All sources</option>
          {["hackernews", "devto", "bbc_rss", "techcrunch_rss", "arstechnica_rss", "theverge_rss", "npr_rss"].map(
            (id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ),
          )}
        </select>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          style={{ ...s.input, minWidth: 140 }}
        >
          <option value="">All statuses</option>
          <option value="ingested">Ingested</option>
          <option value="enriched">Enriched</option>
          <option value="graphed">Graphed</option>
        </select>
        <button onClick={() => void refresh()} style={s.button}>
          Refresh
        </button>
      </div>

      {/* Table */}
      <div style={s.card}>
        <table style={s.table}>
          <thead>
            <tr>
              <th style={s.th}>Title</th>
              <th style={s.th}>Source</th>
              <th style={s.th}>Author</th>
              <th style={s.th}>Status</th>
              <th style={s.th}>Ingested</th>
            </tr>
          </thead>
          <tbody>
            {articles.map((a) => (
              <tr key={a.id} onClick={() => setExpanded(expanded === a.id ? null : a.id)} style={{ cursor: "pointer" }}>
                <td style={{ ...s.td, maxWidth: 400 }}>
                  {a.url ? (
                    <a
                      href={a.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: s.colors.accent, textDecoration: "none" }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {a.title}
                    </a>
                  ) : (
                    a.title
                  )}
                  {expanded === a.id && (
                    <div style={{ marginTop: 8, fontSize: 12, color: s.colors.muted }}>
                      <div>ID: {a.id}</div>
                      {a.tags.length > 0 && (
                        <div style={{ marginTop: 4 }}>
                          {a.tags.map((t) => (
                            <span key={t} style={{ ...s.badge(s.colors.accent), marginRight: 4 }}>
                              {t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </td>
                <td style={s.td}>
                  <span style={s.badge(s.colors.purple)}>{a.source_id}</span>
                </td>
                <td style={{ ...s.td, color: s.colors.muted }}>{a.author ?? "-"}</td>
                <td style={s.td}>
                  <span style={s.badge(statusColor[a.processing_status] ?? s.colors.muted)}>{a.processing_status}</span>
                </td>
                <td style={{ ...s.td, fontSize: 12, color: s.colors.muted }}>
                  {new Date(a.ingested_at).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div style={{ display: "flex", justifyContent: "center", gap: 12, marginTop: 16, alignItems: "center" }}>
        <button
          onClick={() => setPage((p) => Math.max(1, p - 1))}
          disabled={page <= 1}
          style={{ ...s.button, opacity: page <= 1 ? 0.4 : 1 }}
        >
          Prev
        </button>
        <span style={{ color: s.colors.muted, fontSize: 14 }}>
          Page {page} of {totalPages}
        </span>
        <button
          onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          disabled={page >= totalPages}
          style={{ ...s.button, opacity: page >= totalPages ? 0.4 : 1 }}
        >
          Next
        </button>
      </div>
    </div>
  );
}
