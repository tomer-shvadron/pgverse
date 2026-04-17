"use client";

import { useEffect, useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

interface CronJob {
  jobid: number;
  schedule: string;
  command: string;
  nodename: string;
  active: boolean;
  jobname: string;
}

interface Extension {
  name: string;
  version: string;
  schema: string;
}

interface DatabaseStats {
  db_size_bytes: number;
  numbackends: number;
  xact_commit: number;
  xact_rollback: number;
  blks_read: number;
  blks_hit: number;
  tup_returned: number;
  tup_fetched: number;
  tup_inserted: number;
  tup_updated: number;
  tup_deleted: number;
  conflicts: number;
  deadlocks: number;
}

interface TableStat {
  table_name: string;
  live_rows: number;
  dead_rows: number;
  total_size_bytes: number;
  last_vacuum: string | null;
  last_autovacuum: string | null;
  last_analyze: string | null;
}

export default function SystemPage() {
  const [jobs, setJobs] = useState<CronJob[]>([]);
  const [extensions, setExtensions] = useState<Extension[]>([]);
  const [dbStats, setDbStats] = useState<DatabaseStats | null>(null);
  const [tables, setTables] = useState<TableStat[]>([]);
  const [lastRefresh, setLastRefresh] = useState("");
  const [triggeringJob, setTriggeringJob] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [jRes, eRes, dRes] = await Promise.all([
        apiFetch<{ data: CronJob[] }>(`${API.scheduler}/api/jobs`),
        apiFetch<{ data: Extension[] }>(`${API.analytics}/api/metrics/extensions`),
        apiFetch<{ database: DatabaseStats | null; tables: TableStat[] }>(`${API.analytics}/api/metrics/database`),
      ]);
      setJobs(jRes.data);
      setExtensions(eRes.data);
      setDbStats(dRes.database);
      setTables(dRes.tables);
      setLastRefresh(new Date().toLocaleTimeString());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const triggerJob = useCallback(
    async (jobName: string) => {
      setTriggeringJob(jobName);
      try {
        await apiFetch<{ status: string }>(`${API.scheduler}/api/jobs/${encodeURIComponent(jobName)}/run`, {
          method: "POST",
        });
        // Wait a bit then refresh
        setTimeout(() => void refresh(), 1000);
      } catch {
        /* ignore */
      }
      setTriggeringJob(null);
    },
    [refresh],
  );

  const formatBytes = (bytes: number): string => {
    const val = Number(bytes);
    if (val >= 1_073_741_824) return `${(val / 1_073_741_824).toFixed(1)} GB`;
    if (val >= 1_048_576) return `${(val / 1_048_576).toFixed(1)} MB`;
    if (val >= 1_024) return `${(val / 1_024).toFixed(1)} KB`;
    return `${val} B`;
  };

  const formatNumber = (n: number): string => {
    const val = Number(n);
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
    return String(val);
  };

  const cacheHitRatio =
    dbStats && Number(dbStats.blks_hit) + Number(dbStats.blks_read) > 0
      ? ((Number(dbStats.blks_hit) / (Number(dbStats.blks_hit) + Number(dbStats.blks_read))) * 100).toFixed(2)
      : "-";

  // Categorize extensions
  const extensionCategories: Record<string, string> = {
    timescaledb: "Time-Series",
    vector: "Vector Search",
    pg_trgm: "Fuzzy Search",
    age: "Graph Database",
    pg_cron: "Job Scheduling",
    pg_partman: "Partitioning",
    pgaudit: "Audit Logging",
    pg_stat_statements: "Query Performance",
    plpgsql: "Core",
  };

  return (
    <div style={s.pageContainer}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div>
          <h1 style={s.heading}>System Status</h1>
          <p style={s.subheading}>PostgreSQL extensions, pg_cron jobs, and database health</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button onClick={() => void refresh()} style={s.button}>
            Refresh
          </button>
          <span style={{ fontSize: 12, color: s.colors.muted }}>{lastRefresh && `Last: ${lastRefresh}`}</span>
        </div>
      </div>

      {/* Database overview */}
      {dbStats && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 16, marginBottom: 24 }}>
          <div style={s.card}>
            <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Database Size</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: s.colors.accent }}>
              {formatBytes(dbStats.db_size_bytes)}
            </div>
          </div>
          <div style={s.card}>
            <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Connections</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: s.colors.text }}>{Number(dbStats.numbackends)}</div>
          </div>
          <div style={s.card}>
            <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Cache Hit Ratio</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: s.colors.green }}>{cacheHitRatio}%</div>
          </div>
          <div style={s.card}>
            <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Transactions</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: s.colors.text }}>
              {formatNumber(dbStats.xact_commit)}
            </div>
            <div style={{ fontSize: 11, color: s.colors.muted }}>{Number(dbStats.xact_rollback)} rollbacks</div>
          </div>
          <div style={s.card}>
            <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Deadlocks</div>
            <div
              style={{
                fontSize: 28,
                fontWeight: 700,
                color: Number(dbStats.deadlocks) > 0 ? s.colors.red : s.colors.green,
              }}
            >
              {Number(dbStats.deadlocks)}
            </div>
          </div>
        </div>
      )}

      {/* Extensions + Jobs side by side */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 16, marginBottom: 24 }}>
        {/* Extensions */}
        <div style={s.card}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>PostgreSQL Extensions ({extensions.length})</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {extensions.map((ext) => {
              const category = extensionCategories[ext.name] ?? "";
              return (
                <div
                  key={ext.name}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "6px 0",
                    borderBottom: `1px solid ${s.colors.cardBorder}`,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{ext.name}</div>
                    {category && <div style={{ fontSize: 11, color: s.colors.muted }}>{category}</div>}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={s.badge(s.colors.accent)}>v{ext.version}</span>
                    <span style={{ fontSize: 10, color: s.colors.muted }}>{ext.schema}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Cron jobs */}
        <div style={s.card}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>pg_cron Jobs ({jobs.length})</h3>
          <table style={s.table}>
            <thead>
              <tr>
                <th style={s.th}>Job Name</th>
                <th style={s.th}>Schedule</th>
                <th style={s.th}>Status</th>
                <th style={s.th}>Command</th>
                <th style={{ ...s.th, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.jobid}>
                  <td style={{ ...s.td, fontWeight: 600 }}>{j.jobname || `Job #${j.jobid}`}</td>
                  <td style={s.td}>
                    <span
                      style={{
                        fontFamily: "monospace",
                        fontSize: 12,
                        color: s.colors.accent,
                      }}
                    >
                      {j.schedule}
                    </span>
                  </td>
                  <td style={s.td}>
                    <span style={s.badge(j.active ? s.colors.green : s.colors.red)}>
                      {j.active ? "active" : "inactive"}
                    </span>
                  </td>
                  <td style={{ ...s.td, maxWidth: 400 }}>
                    <div
                      style={{
                        fontFamily: "monospace",
                        fontSize: 11,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        color: s.colors.muted,
                      }}
                      title={j.command}
                    >
                      {j.command}
                    </div>
                  </td>
                  <td style={{ ...s.td, textAlign: "right" }}>
                    {j.jobname && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void triggerJob(j.jobname);
                        }}
                        disabled={triggeringJob === j.jobname}
                        style={{
                          ...s.button,
                          padding: "3px 10px",
                          fontSize: 11,
                          background: s.colors.purple,
                          opacity: triggeringJob === j.jobname ? 0.5 : 1,
                        }}
                      >
                        {triggeringJob === j.jobname ? "Running..." : "Run Now"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Table sizes */}
      <div style={s.card}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Table Statistics (top 20 by size)</h3>
        <table style={s.table}>
          <thead>
            <tr>
              <th style={s.th}>Table</th>
              <th style={{ ...s.th, textAlign: "right" }}>Size</th>
              <th style={{ ...s.th, textAlign: "right" }}>Live Rows</th>
              <th style={{ ...s.th, textAlign: "right" }}>Dead Rows</th>
              <th style={s.th}>Last Vacuum</th>
              <th style={s.th}>Last Analyze</th>
            </tr>
          </thead>
          <tbody>
            {tables.map((t) => {
              const deadRatio = Number(t.live_rows) > 0 ? Number(t.dead_rows) / Number(t.live_rows) : 0;
              return (
                <tr key={t.table_name}>
                  <td style={{ ...s.td, fontFamily: "monospace", fontSize: 12 }}>{t.table_name}</td>
                  <td style={{ ...s.td, textAlign: "right", fontWeight: 600 }}>{formatBytes(t.total_size_bytes)}</td>
                  <td style={{ ...s.td, textAlign: "right" }}>{formatNumber(t.live_rows)}</td>
                  <td
                    style={{
                      ...s.td,
                      textAlign: "right",
                      color: deadRatio > 0.2 ? s.colors.yellow : s.colors.muted,
                    }}
                  >
                    {formatNumber(t.dead_rows)}
                  </td>
                  <td style={{ ...s.td, fontSize: 12, color: s.colors.muted }}>
                    {t.last_autovacuum
                      ? new Date(t.last_autovacuum).toLocaleString()
                      : t.last_vacuum
                        ? new Date(t.last_vacuum).toLocaleString()
                        : "never"}
                  </td>
                  <td style={{ ...s.td, fontSize: 12, color: s.colors.muted }}>
                    {t.last_analyze ? new Date(t.last_analyze).toLocaleString() : "never"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
