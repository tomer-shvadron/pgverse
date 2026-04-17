"use client";

import { useEffect, useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

interface QueueStat {
  queue: string;
  depth: number;
  archived: number;
}

interface SourceStat {
  id: string;
  name: string;
  total_articles: number;
  articles_last_hour: number;
  last_fetch_at: string | null;
}

interface PipelineRow {
  service: string;
  event_type: string;
  event_count: number;
  avg_duration_ms: number | null;
  error_count: number;
}

export default function PipelinePage() {
  const [queues, setQueues] = useState<QueueStat[]>([]);
  const [sources, setSources] = useState<SourceStat[]>([]);
  const [pipeline, setPipeline] = useState<PipelineRow[]>([]);
  const [totalArticles, setTotalArticles] = useState(0);
  const [lastRefresh, setLastRefresh] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [qRes, sRes, pRes, aRes] = await Promise.all([
        apiFetch<{ data: QueueStat[] }>(`${API.analytics}/api/metrics/queue`),
        apiFetch<{ data: SourceStat[] }>(`${API.analytics}/api/metrics/sources`),
        apiFetch<{ data: PipelineRow[] }>(`${API.analytics}/api/metrics/pipeline?range=1h`),
        apiFetch<{ total: number }>(`${API.ingestion}/api/articles?pageSize=1`),
      ]);
      setQueues(qRes.data);
      setSources(sRes.data);
      setPipeline(pRes.data);
      setTotalArticles(aRes.total);
      setLastRefresh(new Date().toLocaleTimeString());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 5_000);
    return () => clearInterval(id);
  }, [refresh]);

  const totalInQueue = queues.reduce((a, q) => a + q.depth, 0);
  const pipelineByService = pipeline.reduce<Record<string, { events: number; errors: number; avgMs: number | null }>>(
    (acc, r) => {
      const prev = acc[r.service] ?? { events: 0, errors: 0, avgMs: null };
      acc[r.service] = {
        events: prev.events + Number(r.event_count),
        errors: prev.errors + Number(r.error_count),
        avgMs: r.avg_duration_ms ?? prev.avgMs,
      };
      return acc;
    },
    {},
  );

  const stages = [
    { name: "Ingestion", service: "ingestion", color: s.colors.accent },
    { name: "Enrichment", service: "enrichment", color: s.colors.green },
    { name: "Graph", service: "graph", color: s.colors.purple },
  ];

  return (
    <div style={s.pageContainer}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div>
          <h1 style={s.heading}>Pipeline Overview</h1>
          <p style={s.subheading}>Real-time article processing pipeline status</p>
        </div>
        <span style={{ fontSize: 12, color: s.colors.muted }}>Auto-refresh 5s {lastRefresh && `| ${lastRefresh}`}</span>
      </div>

      {/* Top-level stats */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: 24 }}>
        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Total Articles</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: s.colors.accent }}>{totalArticles}</div>
        </div>
        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>In Queue</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: totalInQueue > 0 ? s.colors.yellow : s.colors.green }}>
            {totalInQueue}
          </div>
        </div>
        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Sources Active</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: s.colors.green }}>{sources.length}</div>
        </div>
        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Events (1h)</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: s.colors.text }}>
            {pipeline.reduce((a, r) => a + Number(r.event_count), 0)}
          </div>
        </div>
      </div>

      {/* Pipeline stages */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
        {stages.map((stage) => {
          const data = pipelineByService[stage.service];
          return (
            <div key={stage.service} style={{ ...s.card, borderTop: `3px solid ${stage.color}` }}>
              <h3 style={{ margin: 0, color: stage.color }}>{stage.name}</h3>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
                <div>
                  <div style={{ fontSize: 11, color: s.colors.muted }}>Events</div>
                  <div style={{ fontSize: 20, fontWeight: 600 }}>{data?.events ?? 0}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: s.colors.muted }}>Errors</div>
                  <div
                    style={{
                      fontSize: 20,
                      fontWeight: 600,
                      color: (data?.errors ?? 0) > 0 ? s.colors.red : s.colors.green,
                    }}
                  >
                    {data?.errors ?? 0}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Queue depths + Sources side by side */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 16 }}>
        {/* Queues */}
        <div style={s.card}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Queue Depths</h3>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Queue</th>
                <th style={{ ...s.th, textAlign: "right" }}>Depth</th>
                <th style={{ ...s.th, textAlign: "right" }}>Archived</th>
              </tr>
            </thead>
            <tbody>
              {queues.map((q) => (
                <tr key={q.queue}>
                  <td style={s.td}>{q.queue.replace(/_/g, " ")}</td>
                  <td
                    style={{
                      ...s.td,
                      textAlign: "right",
                      fontWeight: 600,
                      color: q.depth > 0 ? s.colors.yellow : s.colors.green,
                    }}
                  >
                    {q.depth}
                  </td>
                  <td style={{ ...s.td, textAlign: "right", color: s.colors.muted }}>{q.archived}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Sources */}
        <div style={s.card}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Data Sources</h3>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Source</th>
                <th style={{ ...s.th, textAlign: "right" }}>Total</th>
                <th style={{ ...s.th, textAlign: "right" }}>Last Hour</th>
                <th style={s.th}>Last Fetch</th>
              </tr>
            </thead>
            <tbody>
              {sources.map((src) => (
                <tr key={src.id}>
                  <td style={s.td}>{src.name}</td>
                  <td style={{ ...s.td, textAlign: "right", fontWeight: 600 }}>{src.total_articles}</td>
                  <td style={{ ...s.td, textAlign: "right", color: s.colors.green }}>{src.articles_last_hour}</td>
                  <td style={{ ...s.td, color: s.colors.muted, fontSize: 12 }}>
                    {src.last_fetch_at ? new Date(src.last_fetch_at).toLocaleTimeString() : "never"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
