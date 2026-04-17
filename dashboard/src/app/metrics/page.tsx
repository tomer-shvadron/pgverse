"use client";

import { useEffect, useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

interface PipelineRow {
  bucket: string;
  service: string;
  event_type: string;
  event_count: number;
  avg_duration_ms: number | null;
  error_count: number;
}

interface LatencyRow {
  service: string;
  p50: number | null;
  p95: number | null;
  p99: number | null;
  total_events: number;
}

type TimeRange = "1h" | "6h" | "24h" | "7d";

const serviceColors: Record<string, string> = {
  ingestion: s.colors.accent,
  enrichment: s.colors.green,
  graph: s.colors.purple,
};

export default function MetricsPage() {
  const [range, setRange] = useState<TimeRange>("1h");
  const [pipeline, setPipeline] = useState<PipelineRow[]>([]);
  const [latency, setLatency] = useState<LatencyRow[]>([]);
  const [lastRefresh, setLastRefresh] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [pRes, lRes] = await Promise.all([
        apiFetch<{ data: PipelineRow[] }>(`${API.analytics}/api/metrics/pipeline?range=${range}`),
        apiFetch<{ data: LatencyRow[] }>(`${API.analytics}/api/metrics/pipeline/latency?range=${range}`),
      ]);
      setPipeline(pRes.data);
      setLatency(lRes.data);
      setLastRefresh(new Date().toLocaleTimeString());
    } catch {
      /* ignore */
    }
  }, [range]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(id);
  }, [refresh]);

  // Aggregate pipeline data by service
  const byService = pipeline.reduce<
    Record<string, { events: number; errors: number; avgMs: number | null; buckets: PipelineRow[] }>
  >((acc, r) => {
    const prev = acc[r.service] ?? { events: 0, errors: 0, avgMs: null, buckets: [] };
    acc[r.service] = {
      events: prev.events + Number(r.event_count),
      errors: prev.errors + Number(r.error_count),
      avgMs: r.avg_duration_ms ?? prev.avgMs,
      buckets: [...prev.buckets, r],
    };
    return acc;
  }, {});

  // Aggregate by time bucket for the throughput chart
  const bucketMap = pipeline.reduce<Record<string, Record<string, number>>>((acc, r) => {
    const key = r.bucket;
    if (!acc[key]) acc[key] = {};
    acc[key][r.service] = (acc[key][r.service] ?? 0) + Number(r.event_count);
    return acc;
  }, {});

  const sortedBuckets = Object.entries(bucketMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-60);

  const maxEvents = Math.max(...sortedBuckets.map(([, svc]) => Math.max(...Object.values(svc))), 1);

  return (
    <div style={s.pageContainer}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div>
          <h1 style={s.heading}>Pipeline Metrics</h1>
          <p style={s.subheading}>TimescaleDB continuous aggregates — real-time throughput and latency</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {(["1h", "6h", "24h", "7d"] as TimeRange[]).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              style={{
                ...s.button,
                background: range === r ? s.colors.accent : s.colors.card,
                color: range === r ? "#0f172a" : s.colors.muted,
                padding: "6px 14px",
                fontSize: 13,
                border: `1px solid ${s.colors.cardBorder}`,
              }}
            >
              {r}
            </button>
          ))}
          <span style={{ fontSize: 12, color: s.colors.muted, marginLeft: 8 }}>
            Auto-refresh 10s {lastRefresh && `| ${lastRefresh}`}
          </span>
        </div>
      </div>

      {/* Service summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
        {["ingestion", "enrichment", "graph"].map((svc) => {
          const data = byService[svc];
          const color = serviceColors[svc] ?? s.colors.muted;
          return (
            <div key={svc} style={{ ...s.card, borderTop: `3px solid ${color}` }}>
              <h3 style={{ margin: 0, color, textTransform: "capitalize" }}>{svc}</h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginTop: 12 }}>
                <div>
                  <div style={{ fontSize: 11, color: s.colors.muted }}>Events</div>
                  <div style={{ fontSize: 22, fontWeight: 700 }}>{data?.events ?? 0}</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: s.colors.muted }}>Errors</div>
                  <div
                    style={{
                      fontSize: 22,
                      fontWeight: 700,
                      color: (data?.errors ?? 0) > 0 ? s.colors.red : s.colors.green,
                    }}
                  >
                    {data?.errors ?? 0}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: s.colors.muted }}>Avg (ms)</div>
                  <div style={{ fontSize: 22, fontWeight: 700 }}>
                    {data?.avgMs != null ? Number(data.avgMs).toFixed(1) : "-"}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Throughput chart (bar chart) */}
      <div style={{ ...s.card, marginBottom: 24 }}>
        <h3 style={{ margin: "0 0 16px", fontSize: 16 }}>
          Throughput (events per minute, last {sortedBuckets.length} buckets)
        </h3>
        {sortedBuckets.length > 0 ? (
          <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 120, overflow: "hidden" }}>
            {sortedBuckets.map(([bucket, svcs]) => {
              const time = new Date(bucket).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
              return (
                <div
                  key={bucket}
                  style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}
                  title={`${time}\n${Object.entries(svcs)
                    .map(([k, v]) => `${k}: ${v}`)
                    .join("\n")}`}
                >
                  {["graph", "enrichment", "ingestion"].map((svc) => {
                    const val = svcs[svc] ?? 0;
                    return (
                      <div
                        key={svc}
                        style={{
                          width: "100%",
                          height: Math.max(0, (val / maxEvents) * 35),
                          background: serviceColors[svc] ?? s.colors.muted,
                          borderRadius: 1,
                          minHeight: val > 0 ? 2 : 0,
                        }}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ padding: 24, textAlign: "center", color: s.colors.muted, fontSize: 13 }}>
            No pipeline events in the selected range
          </div>
        )}
        <div style={{ display: "flex", gap: 16, marginTop: 12, justifyContent: "center" }}>
          {Object.entries(serviceColors).map(([svc, color]) => (
            <div
              key={svc}
              style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: s.colors.muted }}
            >
              <div style={{ width: 12, height: 12, background: color, borderRadius: 2 }} />
              {svc}
            </div>
          ))}
        </div>
      </div>

      {/* Latency percentiles */}
      <div style={s.card}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Processing Latency (percentiles)</h3>
        {latency.length > 0 ? (
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Service</th>
                <th style={{ ...s.th, textAlign: "right" }}>p50 (ms)</th>
                <th style={{ ...s.th, textAlign: "right" }}>p95 (ms)</th>
                <th style={{ ...s.th, textAlign: "right" }}>p99 (ms)</th>
                <th style={{ ...s.th, textAlign: "right" }}>Total Events</th>
              </tr>
            </thead>
            <tbody>
              {latency.map((l) => {
                const color = serviceColors[l.service] ?? s.colors.muted;
                return (
                  <tr key={l.service}>
                    <td style={s.td}>
                      <span style={s.badge(color)}>{l.service}</span>
                    </td>
                    <td style={{ ...s.td, textAlign: "right", fontWeight: 600 }}>
                      {l.p50 != null ? Number(l.p50).toFixed(1) : "-"}
                    </td>
                    <td style={{ ...s.td, textAlign: "right", fontWeight: 600 }}>
                      {l.p95 != null ? Number(l.p95).toFixed(1) : "-"}
                    </td>
                    <td style={{ ...s.td, textAlign: "right", fontWeight: 600, color: s.colors.yellow }}>
                      {l.p99 != null ? Number(l.p99).toFixed(1) : "-"}
                    </td>
                    <td style={{ ...s.td, textAlign: "right", color: s.colors.muted }}>{Number(l.total_events)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div style={{ padding: 24, textAlign: "center", color: s.colors.muted, fontSize: 13 }}>
            No latency data in the selected range
          </div>
        )}
      </div>
    </div>
  );
}
