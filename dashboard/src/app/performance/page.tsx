"use client";

import { useEffect, useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

interface QueryStat {
  query: string;
  calls: number;
  mean_exec_time: number;
  total_exec_time: number;
  rows: number;
  shared_blks_hit: number;
  shared_blks_read: number;
}

type SortField = "mean_exec_time" | "total_exec_time" | "calls" | "rows";

export default function PerformancePage() {
  const [queries, setQueries] = useState<QueryStat[]>([]);
  const [sortBy, setSortBy] = useState<SortField>("mean_exec_time");
  const [expanded, setExpanded] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: QueryStat[] }>(`${API.analytics}/api/metrics/queries`);
      setQueries(res.data);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const sorted = [...queries].sort((a, b) => Number(b[sortBy]) - Number(a[sortBy]));

  const formatMs = (ms: number): string => {
    const val = Number(ms);
    if (val < 1) return `${(val * 1000).toFixed(0)} \u00b5s`;
    if (val < 1000) return `${val.toFixed(2)} ms`;
    return `${(val / 1000).toFixed(2)} s`;
  };

  const formatNumber = (n: number): string => {
    const val = Number(n);
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
    return String(val);
  };

  const hitRate = (hit: number, read: number): string => {
    const total = Number(hit) + Number(read);
    if (total === 0) return "-";
    return `${((Number(hit) / total) * 100).toFixed(1)}%`;
  };

  const sortHeaders: { field: SortField; label: string }[] = [
    { field: "mean_exec_time", label: "Avg Time" },
    { field: "total_exec_time", label: "Total Time" },
    { field: "calls", label: "Calls" },
    { field: "rows", label: "Rows" },
  ];

  return (
    <div style={s.pageContainer}>
      <h1 style={s.heading}>Query Performance</h1>
      <p style={s.subheading}>pg_stat_statements — top 20 queries by execution time</p>

      {/* Sort controls */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "center" }}>
        <span style={{ fontSize: 13, color: s.colors.muted }}>Sort by:</span>
        {sortHeaders.map((h) => (
          <button
            key={h.field}
            onClick={() => setSortBy(h.field)}
            style={{
              ...s.button,
              background: sortBy === h.field ? s.colors.accent : s.colors.card,
              color: sortBy === h.field ? "#0f172a" : s.colors.muted,
              padding: "6px 14px",
              fontSize: 13,
              border: `1px solid ${s.colors.cardBorder}`,
            }}
          >
            {h.label}
          </button>
        ))}
        <button onClick={() => void refresh()} style={{ ...s.button, marginLeft: "auto" }}>
          Refresh
        </button>
      </div>

      {/* Query table */}
      <div style={s.card}>
        <table style={s.table}>
          <thead>
            <tr>
              <th style={{ ...s.th, width: 40 }}>#</th>
              <th style={s.th}>Query</th>
              <th style={{ ...s.th, textAlign: "right" }}>Avg Time</th>
              <th style={{ ...s.th, textAlign: "right" }}>Total Time</th>
              <th style={{ ...s.th, textAlign: "right" }}>Calls</th>
              <th style={{ ...s.th, textAlign: "right" }}>Rows</th>
              <th style={{ ...s.th, textAlign: "right" }}>Cache Hit</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((q, i) => {
              const meanMs = Number(q.mean_exec_time);
              const barColor = meanMs > 100 ? s.colors.red : meanMs > 10 ? s.colors.yellow : s.colors.green;
              return (
                <tr key={i} onClick={() => setExpanded(expanded === i ? null : i)} style={{ cursor: "pointer" }}>
                  <td style={{ ...s.td, color: s.colors.muted, fontSize: 12 }}>{i + 1}</td>
                  <td style={{ ...s.td, maxWidth: 500 }}>
                    <div style={{ position: "relative" }}>
                      <div
                        style={{
                          fontFamily: "monospace",
                          fontSize: 12,
                          whiteSpace: expanded === i ? "pre-wrap" : "nowrap",
                          overflow: expanded === i ? "visible" : "hidden",
                          textOverflow: "ellipsis",
                          color: s.colors.text,
                          lineHeight: 1.5,
                        }}
                      >
                        {q.query}
                      </div>
                      {/* Performance bar */}
                      <div
                        style={{
                          marginTop: 4,
                          height: 3,
                          borderRadius: 2,
                          background: `${barColor}33`,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${Math.min(100, (meanMs / 200) * 100)}%`,
                            background: barColor,
                            borderRadius: 2,
                          }}
                        />
                      </div>
                    </div>
                  </td>
                  <td style={{ ...s.td, textAlign: "right", fontWeight: 600, color: barColor, whiteSpace: "nowrap" }}>
                    {formatMs(q.mean_exec_time)}
                  </td>
                  <td style={{ ...s.td, textAlign: "right", whiteSpace: "nowrap" }}>{formatMs(q.total_exec_time)}</td>
                  <td style={{ ...s.td, textAlign: "right" }}>{formatNumber(q.calls)}</td>
                  <td style={{ ...s.td, textAlign: "right" }}>{formatNumber(q.rows)}</td>
                  <td style={{ ...s.td, textAlign: "right", color: s.colors.green }}>
                    {hitRate(q.shared_blks_hit, q.shared_blks_read)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {queries.length === 0 && (
          <div style={{ padding: 24, textAlign: "center", color: s.colors.muted, fontSize: 13 }}>
            No query stats available. pg_stat_statements may not have collected data yet.
          </div>
        )}
      </div>
    </div>
  );
}
