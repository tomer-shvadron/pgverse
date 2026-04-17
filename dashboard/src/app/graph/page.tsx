"use client";

import { useEffect, useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

interface GraphStats {
  nodes: { label: string; cnt: string }[];
  edges: { type: string; cnt: string }[];
}

interface Neighbor {
  label: string;
  props: string;
  rel_type: string;
}

export default function GraphPage() {
  const [stats, setStats] = useState<GraphStats | null>(null);
  const [nodeId, setNodeId] = useState("");
  const [neighbors, setNeighbors] = useState<Neighbor[]>([]);
  const [neighborsLoading, setNeighborsLoading] = useState(false);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    try {
      const res = await apiFetch<GraphStats>(`${API.graph}/api/graph/stats`);
      setStats(res);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const exploreNode = useCallback(async () => {
    if (!nodeId.trim()) return;
    setNeighborsLoading(true);
    try {
      const res = await apiFetch<{ data: Neighbor[] }>(
        `${API.graph}/api/graph/neighbors/${encodeURIComponent(nodeId)}`,
      );
      setNeighbors(res.data);
    } catch {
      setNeighbors([]);
    }
    setNeighborsLoading(false);
  }, [nodeId]);

  const totalNodes = stats?.nodes.reduce((a, n) => a + Number(n.cnt), 0) ?? 0;
  const totalEdges = stats?.edges.reduce((a, e) => a + Number(e.cnt), 0) ?? 0;

  const nodeColors: Record<string, string> = {
    Article: s.colors.accent,
    Author: s.colors.green,
    Topic: s.colors.purple,
    Source: s.colors.yellow,
  };

  const edgeColors: Record<string, string> = {
    WROTE: s.colors.green,
    TAGGED_WITH: s.colors.purple,
    SIMILAR_TO: s.colors.accent,
    FROM_SOURCE: s.colors.yellow,
  };

  const filteredNeighbors = selectedLabel ? neighbors.filter((n) => n.label === selectedLabel) : neighbors;

  const neighborLabels = [...new Set(neighbors.map((n) => n.label))];

  return (
    <div style={s.pageContainer}>
      <h1 style={s.heading}>Graph Explorer</h1>
      <p style={s.subheading}>Apache AGE knowledge graph — articles, authors, topics, and sources</p>

      {/* Summary stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16, marginBottom: 24 }}>
        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase", marginBottom: 12 }}>
            Nodes ({totalNodes} total)
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12 }}>
            {stats?.nodes.map((n) => {
              const color = nodeColors[n.label] ?? s.colors.muted;
              return (
                <div key={n.label} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 12, height: 12, borderRadius: "50%", background: color, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: 20, fontWeight: 700, color }}>{Number(n.cnt)}</div>
                    <div style={{ fontSize: 11, color: s.colors.muted }}>{n.label}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase", marginBottom: 12 }}>
            Edges ({totalEdges} total)
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 12 }}>
            {stats?.edges.map((e) => {
              const color = edgeColors[e.type] ?? s.colors.muted;
              return (
                <div key={e.type} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 20, height: 3, background: color, flexShrink: 0, borderRadius: 2 }} />
                  <div>
                    <div style={{ fontSize: 20, fontWeight: 700, color }}>{Number(e.cnt)}</div>
                    <div style={{ fontSize: 11, color: s.colors.muted }}>{e.type}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Node explorer */}
      <div style={s.card}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Explore Node Neighbors</h3>
        <div style={{ display: "flex", gap: 12, marginBottom: 16 }}>
          <input
            value={nodeId}
            onChange={(e) => setNodeId(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void exploreNode()}
            placeholder="Enter a node ID (article title, author name, topic)..."
            style={{ ...s.input, flex: 1, fontSize: 14 }}
          />
          <button onClick={() => void exploreNode()} disabled={neighborsLoading} style={s.button}>
            {neighborsLoading ? "Loading..." : "Explore"}
          </button>
        </div>

        {neighbors.length > 0 && (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
              <button
                onClick={() => setSelectedLabel(null)}
                style={{
                  ...s.button,
                  background: selectedLabel === null ? s.colors.accent : s.colors.card,
                  color: selectedLabel === null ? "#0f172a" : s.colors.muted,
                  padding: "4px 12px",
                  fontSize: 12,
                  border: `1px solid ${s.colors.cardBorder}`,
                }}
              >
                All ({neighbors.length})
              </button>
              {neighborLabels.map((label) => {
                const count = neighbors.filter((n) => n.label === label).length;
                const color = nodeColors[label] ?? s.colors.muted;
                return (
                  <button
                    key={label}
                    onClick={() => setSelectedLabel(selectedLabel === label ? null : label)}
                    style={{
                      ...s.button,
                      background: selectedLabel === label ? color : s.colors.card,
                      color: selectedLabel === label ? "#0f172a" : color,
                      padding: "4px 12px",
                      fontSize: 12,
                      border: `1px solid ${color}44`,
                    }}
                  >
                    {label} ({count})
                  </button>
                );
              })}
            </div>

            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Type</th>
                  <th style={s.th}>Relationship</th>
                  <th style={s.th}>Properties</th>
                </tr>
              </thead>
              <tbody>
                {filteredNeighbors.map((n, i) => {
                  const color = nodeColors[n.label] ?? s.colors.muted;
                  let parsed: Record<string, unknown> = {};
                  try {
                    parsed = JSON.parse(n.props) as Record<string, unknown>;
                  } catch {
                    /* ignore */
                  }
                  return (
                    <tr key={i}>
                      <td style={s.td}>
                        <span style={s.badge(color)}>{n.label}</span>
                      </td>
                      <td style={s.td}>
                        <span style={{ ...s.badge(edgeColors[n.rel_type] ?? s.colors.muted) }}>{n.rel_type}</span>
                      </td>
                      <td style={{ ...s.td, fontSize: 12 }}>
                        {Object.entries(parsed).map(([k, v]) => (
                          <span key={k} style={{ marginRight: 12, color: s.colors.muted }}>
                            <strong style={{ color: s.colors.text }}>{k}:</strong> {String(v).substring(0, 80)}
                            {String(v).length > 80 ? "..." : ""}
                          </span>
                        ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}

        {neighbors.length === 0 && nodeId && !neighborsLoading && (
          <div style={{ padding: 24, textAlign: "center", color: s.colors.muted, fontSize: 13 }}>
            No neighbors found. Try an article title, author name, or topic.
          </div>
        )}

        {!nodeId && (
          <div style={{ padding: 24, textAlign: "center", color: s.colors.muted, fontSize: 13 }}>
            Enter a node identifier to explore its connections in the knowledge graph.
          </div>
        )}
      </div>
    </div>
  );
}
