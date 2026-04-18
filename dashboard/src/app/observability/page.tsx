"use client";

import { useEffect, useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

// ── Types ────────────────────────────────────────────────────────────

interface E2ELatency {
  article_id: string;
  source_id: string;
  ingested_at: string;
  total_pipeline_ms: number | null;
  ingest_to_enrich_ms: number | null;
  enrich_to_graph_ms: number | null;
  ingest_processing_ms: number | null;
  enrich_processing_ms: number | null;
  graph_processing_ms: number | null;
}

interface QueueAge {
  queue_name: string;
  pending_messages: number;
  oldest_msg_age_sec: number | null;
  newest_msg_age_sec: number | null;
  avg_msg_age_sec: number | null;
  p95_msg_age_sec: number | null;
  max_read_count: number | null;
}

interface SourcePerf {
  source_id: string;
  total_fetches: number;
  successful_fetches: number;
  failed_fetches: number;
  avg_fetch_ms: number | null;
  p95_fetch_ms: number | null;
  max_fetch_ms: number | null;
  avg_articles_per_fetch: number | null;
  avg_new_per_fetch: number | null;
  dedup_rate_pct: number | null;
  last_fetch_at: string | null;
}

interface EventLatency {
  service: string;
  event_type: string;
  total_events: number;
  avg_ms: number | null;
  p50_ms: number | null;
  p95_ms: number | null;
  p99_ms: number | null;
  min_ms: number | null;
  max_ms: number | null;
  errors: number;
}

interface Throughput {
  event_type: string;
  total_last_10min: number;
  per_minute: number;
}

interface ErrorSummary {
  service: string;
  event_type: string;
  error_count: number;
  last_error_at: string;
  error_samples: string[];
}

interface Resources {
  total_connections: number;
  active_connections: number;
  idle_connections: number;
  waiting_connections: number;
  max_connections: number;
  db_size_bytes: number;
  total_table_bytes: number;
  total_live_rows: number;
  total_dead_rows: number;
  total_xact_commit: number;
  total_xact_rollback: number;
  cache_hits: number;
  disk_reads: number;
}

// ── Helpers ──────────────────────────────────────────────────────────

const fmt = (val: number | null | undefined, decimals = 1): string =>
  val != null ? Number(val).toFixed(decimals) : "-";

const fmtBytes = (bytes: number): string => {
  if (bytes >= 1_073_741_824) return `${(bytes / 1_073_741_824).toFixed(1)} GB`;
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
};

const fmtNum = (n: number): string => n.toLocaleString();

const serviceColor = (svc: string): string => {
  const map: Record<string, string> = {
    ingestion: s.colors.accent,
    enrichment: s.colors.green,
    graph: s.colors.purple,
  };
  return map[svc] ?? s.colors.muted;
};

const stageLabel = (eventType: string): string => {
  const map: Record<string, string> = {
    article_ingested: "Ingested",
    article_enriched: "Enriched",
    article_graphed: "Graphed",
  };
  return map[eventType] ?? eventType;
};

const queueSeverity = (pending: number): string => {
  if (pending > 1000) return s.colors.red;
  if (pending > 100) return s.colors.yellow;
  return s.colors.green;
};

// ── Stat card component ──────────────────────────────────────────────

function StatCard({
  label,
  value,
  color,
  sub,
}: {
  label: string;
  value: string;
  color?: string;
  sub?: string;
}) {
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ fontSize: 11, color: s.colors.muted, marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em" }}>
        {label}
      </div>
      <div style={{ fontSize: 28, fontWeight: 700, color: color ?? s.colors.text }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: s.colors.muted, marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

// ── Bar component ────────────────────────────────────────────────────

function HBar({ value, max, color, width = 120 }: { value: number; max: number; color: string; width?: number }) {
  const pct = max > 0 ? Math.min(value / max, 1) : 0;
  return (
    <div
      style={{
        width,
        height: 8,
        background: `${color}22`,
        borderRadius: 4,
        overflow: "hidden",
        display: "inline-block",
        verticalAlign: "middle",
      }}
    >
      <div style={{ width: `${pct * 100}%`, height: "100%", background: color, borderRadius: 4 }} />
    </div>
  );
}

// ── Main page ────────────────────────────────────────────────────────

const BASE = `${API.analytics}/api/metrics/observability`;

export default function ObservabilityPage() {
  const [e2e, setE2e] = useState<E2ELatency[]>([]);
  const [queues, setQueues] = useState<QueueAge[]>([]);
  const [sources, setSources] = useState<SourcePerf[]>([]);
  const [eventLat, setEventLat] = useState<EventLatency[]>([]);
  const [throughput, setThroughput] = useState<Throughput[]>([]);
  const [errors, setErrors] = useState<ErrorSummary[]>([]);
  const [resources, setResources] = useState<Resources | null>(null);
  const [lastRefresh, setLastRefresh] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [e2eRes, qRes, sRes, elRes, tRes, errRes, rRes] = await Promise.all([
        apiFetch<{ data: E2ELatency[] }>(`${BASE}/e2e-latency?limit=30`),
        apiFetch<{ data: QueueAge[] }>(`${BASE}/queue-ages`),
        apiFetch<{ data: SourcePerf[] }>(`${BASE}/source-performance`),
        apiFetch<{ data: EventLatency[] }>(`${BASE}/event-latency`),
        apiFetch<{ data: Throughput[] }>(`${BASE}/throughput`),
        apiFetch<{ data: ErrorSummary[] }>(`${BASE}/errors`),
        apiFetch<{ data: Resources }>(`${BASE}/resources`),
      ]);
      setE2e(e2eRes.data);
      setQueues(qRes.data);
      setSources(sRes.data);
      setEventLat(elRes.data);
      setThroughput(tRes.data);
      setErrors(errRes.data);
      setResources(rRes.data);
      setLastRefresh(new Date().toLocaleTimeString());
    } catch {
      /* ignore — views might not exist yet */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(id);
  }, [refresh]);

  const cacheHitRate =
    resources && (resources.cache_hits + resources.disk_reads) > 0
      ? ((resources.cache_hits / (resources.cache_hits + resources.disk_reads)) * 100).toFixed(2)
      : "-";

  const deadRowPct =
    resources && resources.total_live_rows > 0
      ? ((resources.total_dead_rows / resources.total_live_rows) * 100).toFixed(1)
      : "0";

  const maxFetchMs = Math.max(...sources.map((r) => Number(r.max_fetch_ms ?? 0)), 1);
  const maxE2eMs = Math.max(...e2e.map((r) => Number(r.total_pipeline_ms ?? 0)), 1);

  return (
    <div style={s.pageContainer}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 24 }}>
        <div>
          <h1 style={s.heading}>System Observability</h1>
          <p style={s.subheading}>
            PostgreSQL-powered performance views — auto-refreshes every 10s
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={() => void refresh()} style={{ ...s.button, padding: "6px 14px", fontSize: 13 }}>
            Refresh Now
          </button>
          <span style={{ fontSize: 12, color: s.colors.muted }}>
            {lastRefresh && `Last: ${lastRefresh}`}
          </span>
        </div>
      </div>

      {/* ═══ Section 1: Resource Snapshot ═══ */}
      <div style={{ ...s.card, marginBottom: 20 }}>
        <h3 style={{ margin: "0 0 16px", fontSize: 16, color: s.colors.accent }}>
          PostgreSQL Resources
        </h3>
        {resources ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 16 }}>
            <StatCard
              label="Connections"
              value={`${resources.active_connections} / ${resources.max_connections}`}
              sub={`${resources.idle_connections} idle, ${resources.waiting_connections} waiting`}
              color={resources.active_connections > resources.max_connections * 0.8 ? s.colors.red : s.colors.green}
            />
            <StatCard label="DB Size" value={fmtBytes(resources.db_size_bytes)} sub={`Tables: ${fmtBytes(resources.total_table_bytes)}`} />
            <StatCard label="Live Rows" value={fmtNum(resources.total_live_rows)} sub={`Dead: ${fmtNum(resources.total_dead_rows)} (${deadRowPct}%)`} color={Number(deadRowPct) > 20 ? s.colors.yellow : s.colors.text} />
            <StatCard label="Cache Hit %" value={`${cacheHitRate}%`} color={Number(cacheHitRate) > 99 ? s.colors.green : Number(cacheHitRate) > 95 ? s.colors.yellow : s.colors.red} sub={`${fmtNum(resources.cache_hits)} hits`} />
            <StatCard label="Commits" value={fmtNum(resources.total_xact_commit)} sub={`Rollbacks: ${fmtNum(resources.total_xact_rollback)}`} />
            <StatCard label="Disk Reads" value={fmtNum(resources.disk_reads)} color={resources.disk_reads > 10000 ? s.colors.yellow : s.colors.text} />
          </div>
        ) : (
          <div style={{ color: s.colors.muted, fontSize: 13, textAlign: "center", padding: 16 }}>Loading...</div>
        )}
      </div>

      {/* ═══ Section 2: Stage Throughput + Queue Backlog ═══ */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 20 }}>
        {/* Throughput */}
        <div style={s.card}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16, color: s.colors.green }}>
            Stage Throughput (last 10 min)
          </h3>
          {throughput.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {throughput.map((t) => (
                <div key={t.event_type} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ width: 100, fontSize: 13, fontWeight: 600, color: s.colors.text }}>
                    {stageLabel(t.event_type)}
                  </div>
                  <HBar value={Number(t.per_minute)} max={Math.max(...throughput.map((x) => Number(x.per_minute)), 1)} color={s.colors.accent} width={200} />
                  <div style={{ fontSize: 22, fontWeight: 700, color: s.colors.text }}>
                    {fmt(Number(t.per_minute), 1)}
                  </div>
                  <div style={{ fontSize: 12, color: s.colors.muted }}>/min</div>
                  <div style={{ fontSize: 12, color: s.colors.muted, marginLeft: "auto" }}>
                    {fmtNum(Number(t.total_last_10min))} total
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ color: s.colors.muted, fontSize: 13, textAlign: "center", padding: 16 }}>No events in last 10 min</div>
          )}
        </div>

        {/* Queue backlog */}
        <div style={s.card}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16, color: s.colors.yellow }}>
            Queue Backlog
          </h3>
          {queues.length > 0 ? (
            <table style={s.table}>
              <thead>
                <tr>
                  <th style={s.th}>Queue</th>
                  <th style={{ ...s.th, textAlign: "right" }}>Pending</th>
                  <th style={{ ...s.th, textAlign: "right" }}>Oldest (s)</th>
                  <th style={{ ...s.th, textAlign: "right" }}>Avg (s)</th>
                  <th style={{ ...s.th, textAlign: "right" }}>P95 (s)</th>
                </tr>
              </thead>
              <tbody>
                {queues.map((q) => (
                  <tr key={q.queue_name}>
                    <td style={s.td}>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{q.queue_name}</span>
                    </td>
                    <td style={{ ...s.td, textAlign: "right" }}>
                      <span
                        style={{
                          ...s.badge(queueSeverity(Number(q.pending_messages))),
                          fontSize: 14,
                          fontWeight: 700,
                        }}
                      >
                        {fmtNum(Number(q.pending_messages))}
                      </span>
                    </td>
                    <td style={{ ...s.td, textAlign: "right", color: s.colors.muted }}>{fmt(q.oldest_msg_age_sec)}</td>
                    <td style={{ ...s.td, textAlign: "right", color: s.colors.muted }}>{fmt(q.avg_msg_age_sec)}</td>
                    <td style={{ ...s.td, textAlign: "right", color: s.colors.muted }}>{fmt(q.p95_msg_age_sec)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div style={{ color: s.colors.muted, fontSize: 13, textAlign: "center", padding: 16 }}>No queue data</div>
          )}
        </div>
      </div>

      {/* ═══ Section 3: Event-Type Latency Percentiles ═══ */}
      <div style={{ ...s.card, marginBottom: 20 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16, color: s.colors.purple }}>
          Event-Type Latency (last 1 hour)
        </h3>
        {eventLat.length > 0 ? (
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Service</th>
                <th style={s.th}>Event Type</th>
                <th style={{ ...s.th, textAlign: "right" }}>Count</th>
                <th style={{ ...s.th, textAlign: "right" }}>Avg (ms)</th>
                <th style={{ ...s.th, textAlign: "right" }}>P50</th>
                <th style={{ ...s.th, textAlign: "right" }}>P95</th>
                <th style={{ ...s.th, textAlign: "right" }}>P99</th>
                <th style={{ ...s.th, textAlign: "right" }}>Max</th>
                <th style={{ ...s.th, textAlign: "right" }}>Errors</th>
              </tr>
            </thead>
            <tbody>
              {eventLat.map((e) => (
                <tr key={`${e.service}-${e.event_type}`}>
                  <td style={s.td}>
                    <span style={s.badge(serviceColor(e.service))}>{e.service}</span>
                  </td>
                  <td style={{ ...s.td, fontFamily: "monospace", fontSize: 13 }}>{e.event_type}</td>
                  <td style={{ ...s.td, textAlign: "right", color: s.colors.muted }}>{fmtNum(Number(e.total_events))}</td>
                  <td style={{ ...s.td, textAlign: "right", fontWeight: 600 }}>{fmt(e.avg_ms)}</td>
                  <td style={{ ...s.td, textAlign: "right" }}>{fmt(e.p50_ms)}</td>
                  <td style={{ ...s.td, textAlign: "right", color: s.colors.yellow }}>{fmt(e.p95_ms)}</td>
                  <td style={{ ...s.td, textAlign: "right", color: s.colors.red }}>{fmt(e.p99_ms)}</td>
                  <td style={{ ...s.td, textAlign: "right", color: s.colors.muted }}>{fmt(e.max_ms)}</td>
                  <td style={{ ...s.td, textAlign: "right" }}>
                    <span style={{ color: Number(e.errors) > 0 ? s.colors.red : s.colors.green, fontWeight: 600 }}>
                      {Number(e.errors)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div style={{ color: s.colors.muted, fontSize: 13, textAlign: "center", padding: 16 }}>No event data</div>
        )}
      </div>

      {/* ═══ Section 4: Source Fetch Performance ═══ */}
      <div style={{ ...s.card, marginBottom: 20 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16, color: s.colors.accent }}>
          Source Fetch Performance (last 1 hour)
        </h3>
        {sources.length > 0 ? (
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Source</th>
                <th style={{ ...s.th, textAlign: "right" }}>Fetches</th>
                <th style={{ ...s.th, textAlign: "right" }}>OK / Fail</th>
                <th style={{ ...s.th, textAlign: "right" }}>Avg (ms)</th>
                <th style={{ ...s.th, textAlign: "right" }}>P95 (ms)</th>
                <th style={s.th}>Latency</th>
                <th style={{ ...s.th, textAlign: "right" }}>Avg New</th>
                <th style={{ ...s.th, textAlign: "right" }}>Dedup %</th>
              </tr>
            </thead>
            <tbody>
              {sources
                .sort((a, b) => Number(b.avg_fetch_ms ?? 0) - Number(a.avg_fetch_ms ?? 0))
                .map((r) => (
                  <tr key={r.source_id}>
                    <td style={{ ...s.td, fontWeight: 600, fontSize: 13 }}>{r.source_id}</td>
                    <td style={{ ...s.td, textAlign: "right", color: s.colors.muted }}>{Number(r.total_fetches)}</td>
                    <td style={{ ...s.td, textAlign: "right" }}>
                      <span style={{ color: s.colors.green }}>{Number(r.successful_fetches)}</span>
                      {" / "}
                      <span style={{ color: Number(r.failed_fetches) > 0 ? s.colors.red : s.colors.muted }}>
                        {Number(r.failed_fetches)}
                      </span>
                    </td>
                    <td style={{ ...s.td, textAlign: "right", fontWeight: 600 }}>{fmt(r.avg_fetch_ms)}</td>
                    <td style={{ ...s.td, textAlign: "right", color: s.colors.yellow }}>{fmt(r.p95_fetch_ms)}</td>
                    <td style={s.td}>
                      <HBar value={Number(r.max_fetch_ms ?? 0)} max={maxFetchMs} color={s.colors.accent} />
                    </td>
                    <td style={{ ...s.td, textAlign: "right", color: s.colors.muted }}>{fmt(r.avg_new_per_fetch)}</td>
                    <td style={{ ...s.td, textAlign: "right" }}>
                      <span
                        style={{
                          color: Number(r.dedup_rate_pct ?? 0) > 80 ? s.colors.yellow : s.colors.green,
                          fontWeight: 600,
                        }}
                      >
                        {fmt(r.dedup_rate_pct)}%
                      </span>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        ) : (
          <div style={{ color: s.colors.muted, fontSize: 13, textAlign: "center", padding: 16 }}>No fetch data in last hour</div>
        )}
      </div>

      {/* ═══ Section 5: End-to-End Pipeline Latency ═══ */}
      <div style={{ ...s.card, marginBottom: 20 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16, color: s.colors.green }}>
          End-to-End Pipeline Latency (recent articles)
        </h3>
        {e2e.length > 0 ? (
          <>
            {/* Summary stats */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 16 }}>
              {(() => {
                const validE2e = e2e.filter((r) => r.total_pipeline_ms != null);
                const avgTotal = validE2e.length > 0 ? validE2e.reduce((acc, r) => acc + Number(r.total_pipeline_ms), 0) / validE2e.length : 0;
                const avgIngestToEnrich = validE2e.filter((r) => r.ingest_to_enrich_ms != null).reduce((acc, r, _, arr) => acc + Number(r.ingest_to_enrich_ms) / arr.length, 0);
                const avgEnrichToGraph = validE2e.filter((r) => r.enrich_to_graph_ms != null).reduce((acc, r, _, arr) => acc + Number(r.enrich_to_graph_ms) / arr.length, 0);
                const maxTotal = Math.max(...validE2e.map((r) => Number(r.total_pipeline_ms)));
                return (
                  <>
                    <StatCard label="Avg E2E" value={`${fmt(avgTotal, 0)}ms`} color={avgTotal > 5000 ? s.colors.red : s.colors.green} />
                    <StatCard label="Avg Ingest->Enrich" value={`${fmt(avgIngestToEnrich, 0)}ms`} />
                    <StatCard label="Avg Enrich->Graph" value={`${fmt(avgEnrichToGraph, 0)}ms`} />
                    <StatCard label="Max E2E" value={`${fmt(maxTotal, 0)}ms`} color={maxTotal > 10000 ? s.colors.red : s.colors.yellow} />
                  </>
                );
              })()}
            </div>

            {/* Timeline bars */}
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", gap: 4, marginBottom: 4, fontSize: 11, color: s.colors.muted }}>
                <div style={{ width: 100 }}>Source</div>
                <div style={{ flex: 1 }}>Pipeline Timeline</div>
                <div style={{ width: 80, textAlign: "right" }}>Total</div>
              </div>
              {e2e.slice(0, 20).map((r) => {
                const total = Number(r.total_pipeline_ms ?? 0);
                const ingestPct = total > 0 ? (Number(r.ingest_to_enrich_ms ?? 0) / maxE2eMs) * 100 : 0;
                const enrichPct = total > 0 ? (Number(r.enrich_to_graph_ms ?? 0) / maxE2eMs) * 100 : 0;
                return (
                  <div
                    key={r.article_id}
                    style={{ display: "flex", alignItems: "center", gap: 4 }}
                    title={`Ingest->Enrich: ${fmt(r.ingest_to_enrich_ms)}ms | Enrich->Graph: ${fmt(r.enrich_to_graph_ms)}ms | Processing: I=${fmt(r.ingest_processing_ms)}ms E=${fmt(r.enrich_processing_ms)}ms G=${fmt(r.graph_processing_ms)}ms`}
                  >
                    <div style={{ width: 100, fontSize: 11, color: s.colors.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {r.source_id}
                    </div>
                    <div style={{ flex: 1, height: 14, display: "flex", borderRadius: 3, overflow: "hidden", background: `${s.colors.cardBorder}66` }}>
                      <div style={{ width: `${ingestPct}%`, background: s.colors.accent, minWidth: ingestPct > 0 ? 2 : 0 }} />
                      <div style={{ width: `${enrichPct}%`, background: s.colors.green, minWidth: enrichPct > 0 ? 2 : 0 }} />
                    </div>
                    <div style={{ width: 80, textAlign: "right", fontSize: 12, fontWeight: 600, fontFamily: "monospace", color: total > 5000 ? s.colors.red : total > 2000 ? s.colors.yellow : s.colors.text }}>
                      {fmt(total, 0)}ms
                    </div>
                  </div>
                );
              })}
              {/* Legend */}
              <div style={{ display: "flex", gap: 16, marginTop: 8, justifyContent: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: s.colors.muted }}>
                  <div style={{ width: 12, height: 12, background: s.colors.accent, borderRadius: 2 }} />
                  Ingest to Enrich
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: s.colors.muted }}>
                  <div style={{ width: 12, height: 12, background: s.colors.green, borderRadius: 2 }} />
                  Enrich to Graph
                </div>
              </div>
            </div>
          </>
        ) : (
          <div style={{ color: s.colors.muted, fontSize: 13, textAlign: "center", padding: 16 }}>No completed pipeline data</div>
        )}
      </div>

      {/* ═══ Section 6: Error Summary ═══ */}
      <div style={{ ...s.card, marginBottom: 20 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16, color: s.colors.red }}>
          Error Summary (last 1 hour)
        </h3>
        {errors.length > 0 ? (
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Service</th>
                <th style={s.th}>Event Type</th>
                <th style={{ ...s.th, textAlign: "right" }}>Count</th>
                <th style={s.th}>Last Error</th>
                <th style={s.th}>Samples</th>
              </tr>
            </thead>
            <tbody>
              {errors.map((e) => (
                <tr key={`${e.service}-${e.event_type}`}>
                  <td style={s.td}>
                    <span style={s.badge(serviceColor(e.service))}>{e.service}</span>
                  </td>
                  <td style={{ ...s.td, fontFamily: "monospace", fontSize: 13 }}>{e.event_type}</td>
                  <td style={{ ...s.td, textAlign: "right", fontWeight: 700, color: s.colors.red }}>
                    {Number(e.error_count)}
                  </td>
                  <td style={{ ...s.td, fontSize: 12, color: s.colors.muted }}>
                    {e.last_error_at ? new Date(e.last_error_at).toLocaleString() : "-"}
                  </td>
                  <td style={{ ...s.td, fontSize: 12, maxWidth: 400 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {(e.error_samples ?? []).slice(0, 3).map((msg, i) => (
                        <span
                          key={i}
                          style={{
                            ...s.badge(s.colors.red),
                            maxWidth: 180,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={msg}
                        >
                          {msg}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div style={{ color: s.colors.green, fontSize: 13, textAlign: "center", padding: 16, fontWeight: 600 }}>
            No errors in the last hour
          </div>
        )}
      </div>
    </div>
  );
}
