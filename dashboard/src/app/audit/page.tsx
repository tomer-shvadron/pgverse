"use client";

import { useEffect, useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

interface ActivityRow {
  pid: number;
  usename: string;
  datname: string;
  application_name: string;
  client_addr: string | null;
  state: string | null;
  wait_event_type: string | null;
  wait_event: string | null;
  query: string;
  query_start: string | null;
  state_change: string | null;
  duration_sec: number | null;
}

interface SettingRow {
  name: string;
  setting: string;
  short_desc: string;
}

export default function AuditPage() {
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [settings, setSettings] = useState<SettingRow[]>([]);
  const [lastRefresh, setLastRefresh] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [stateFilter, setStateFilter] = useState("");

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch<{ activity: ActivityRow[]; settings: SettingRow[] }>(
        `${API.analytics}/api/metrics/audit`,
      );
      setActivity(res.activity);
      setSettings(res.settings);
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

  const stateColors: Record<string, string> = {
    active: s.colors.green,
    idle: s.colors.muted,
    "idle in transaction": s.colors.yellow,
    "idle in transaction (aborted)": s.colors.red,
    fastpath: s.colors.purple,
    disabled: s.colors.muted,
  };

  const states = [...new Set(activity.map((a) => a.state).filter(Boolean))] as string[];

  const filtered = stateFilter ? activity.filter((a) => a.state === stateFilter) : activity;

  // Group settings by prefix
  const pgauditSettings = settings.filter((s) => s.name.startsWith("pgaudit"));
  const autoExplainSettings = settings.filter((s) => s.name.startsWith("auto_explain"));
  const otherSettings = settings.filter((s) => !s.name.startsWith("pgaudit") && !s.name.startsWith("auto_explain"));

  return (
    <div style={s.pageContainer}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div>
          <h1 style={s.heading}>Audit &amp; Activity</h1>
          <p style={s.subheading}>Database connections, pgaudit config, and auto_explain settings</p>
        </div>
        <span style={{ fontSize: 12, color: s.colors.muted }}>Auto-refresh 5s {lastRefresh && `| ${lastRefresh}`}</span>
      </div>

      {/* Connection summary */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 16, marginBottom: 24 }}>
        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Total Connections</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: s.colors.accent }}>{activity.length}</div>
        </div>
        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Active</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: s.colors.green }}>
            {activity.filter((a) => a.state === "active").length}
          </div>
        </div>
        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Idle</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: s.colors.muted }}>
            {activity.filter((a) => a.state === "idle").length}
          </div>
        </div>
        <div style={s.card}>
          <div style={{ fontSize: 12, color: s.colors.muted, textTransform: "uppercase" }}>Idle in Txn</div>
          <div
            style={{
              fontSize: 32,
              fontWeight: 700,
              color:
                activity.filter((a) => a.state?.startsWith("idle in transaction")).length > 0
                  ? s.colors.yellow
                  : s.colors.green,
            }}
          >
            {activity.filter((a) => a.state?.startsWith("idle in transaction")).length}
          </div>
        </div>
      </div>

      {/* Active connections */}
      <div style={{ ...s.card, marginBottom: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Database Connections</h3>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              onClick={() => setStateFilter("")}
              style={{
                ...s.button,
                background: stateFilter === "" ? s.colors.accent : s.colors.card,
                color: stateFilter === "" ? "#0f172a" : s.colors.muted,
                padding: "4px 10px",
                fontSize: 11,
                border: `1px solid ${s.colors.cardBorder}`,
              }}
            >
              All
            </button>
            {states.map((st) => (
              <button
                key={st}
                onClick={() => setStateFilter(stateFilter === st ? "" : st)}
                style={{
                  ...s.button,
                  background: stateFilter === st ? (stateColors[st] ?? s.colors.muted) : s.colors.card,
                  color: stateFilter === st ? "#0f172a" : (stateColors[st] ?? s.colors.muted),
                  padding: "4px 10px",
                  fontSize: 11,
                  border: `1px solid ${s.colors.cardBorder}`,
                }}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <table style={s.table}>
          <thead>
            <tr>
              <th style={{ ...s.th, width: 50 }}>PID</th>
              <th style={s.th}>Application</th>
              <th style={s.th}>User</th>
              <th style={s.th}>State</th>
              <th style={s.th}>Wait</th>
              <th style={{ ...s.th, textAlign: "right" }}>Duration</th>
              <th style={s.th}>Query</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((a, i) => {
              const color = stateColors[a.state ?? ""] ?? s.colors.muted;
              return (
                <tr key={a.pid} onClick={() => setExpanded(expanded === i ? null : i)} style={{ cursor: "pointer" }}>
                  <td style={{ ...s.td, fontSize: 12, color: s.colors.muted }}>{a.pid}</td>
                  <td style={{ ...s.td, fontSize: 12 }}>{a.application_name || "-"}</td>
                  <td style={{ ...s.td, fontSize: 12 }}>{a.usename}</td>
                  <td style={s.td}>
                    <span style={s.badge(color)}>{a.state ?? "unknown"}</span>
                  </td>
                  <td style={{ ...s.td, fontSize: 12, color: s.colors.muted }}>
                    {a.wait_event_type ? `${a.wait_event_type}/${a.wait_event}` : "-"}
                  </td>
                  <td style={{ ...s.td, textAlign: "right", fontSize: 12, color: s.colors.muted }}>
                    {a.duration_sec != null ? `${Number(a.duration_sec).toFixed(1)}s` : "-"}
                  </td>
                  <td style={{ ...s.td, maxWidth: 400 }}>
                    <div
                      style={{
                        fontFamily: "monospace",
                        fontSize: 11,
                        whiteSpace: expanded === i ? "pre-wrap" : "nowrap",
                        overflow: expanded === i ? "visible" : "hidden",
                        textOverflow: "ellipsis",
                        color: s.colors.text,
                      }}
                    >
                      {a.query || "-"}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Audit & Logging Configuration */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
        {/* pgaudit */}
        <div style={{ ...s.card, borderTop: `3px solid ${s.colors.accent}` }}>
          <h3 style={{ margin: "0 0 12px", color: s.colors.accent, fontSize: 15 }}>pgaudit</h3>
          <div style={{ fontSize: 11, color: s.colors.muted, marginBottom: 12 }}>SQL audit logging extension</div>
          {pgauditSettings.length > 0 ? (
            pgauditSettings.map((st) => (
              <div
                key={st.name}
                style={{ marginBottom: 8, padding: "6px 0", borderBottom: `1px solid ${s.colors.cardBorder}` }}
              >
                <div style={{ fontSize: 12, fontFamily: "monospace", color: s.colors.text }}>{st.name}</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: s.colors.accent, marginTop: 2 }}>
                  {st.setting || "(empty)"}
                </div>
                <div style={{ fontSize: 11, color: s.colors.muted, marginTop: 2 }}>{st.short_desc}</div>
              </div>
            ))
          ) : (
            <div style={{ color: s.colors.muted, fontSize: 12 }}>No pgaudit settings found</div>
          )}
        </div>

        {/* auto_explain */}
        <div style={{ ...s.card, borderTop: `3px solid ${s.colors.green}` }}>
          <h3 style={{ margin: "0 0 12px", color: s.colors.green, fontSize: 15 }}>auto_explain</h3>
          <div style={{ fontSize: 11, color: s.colors.muted, marginBottom: 12 }}>Automatic query plan logging</div>
          {autoExplainSettings.length > 0 ? (
            autoExplainSettings.map((st) => (
              <div
                key={st.name}
                style={{ marginBottom: 8, padding: "6px 0", borderBottom: `1px solid ${s.colors.cardBorder}` }}
              >
                <div style={{ fontSize: 12, fontFamily: "monospace", color: s.colors.text }}>{st.name}</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: s.colors.green, marginTop: 2 }}>
                  {st.setting || "(empty)"}
                </div>
                <div style={{ fontSize: 11, color: s.colors.muted, marginTop: 2 }}>{st.short_desc}</div>
              </div>
            ))
          ) : (
            <div style={{ color: s.colors.muted, fontSize: 12 }}>No auto_explain settings found</div>
          )}
        </div>

        {/* Other log settings */}
        <div style={{ ...s.card, borderTop: `3px solid ${s.colors.purple}` }}>
          <h3 style={{ margin: "0 0 12px", color: s.colors.purple, fontSize: 15 }}>Logging</h3>
          <div style={{ fontSize: 11, color: s.colors.muted, marginBottom: 12 }}>General PostgreSQL logging config</div>
          {otherSettings.length > 0 ? (
            otherSettings.map((st) => (
              <div
                key={st.name}
                style={{ marginBottom: 8, padding: "6px 0", borderBottom: `1px solid ${s.colors.cardBorder}` }}
              >
                <div style={{ fontSize: 12, fontFamily: "monospace", color: s.colors.text }}>{st.name}</div>
                <div style={{ fontSize: 13, fontWeight: 600, color: s.colors.purple, marginTop: 2 }}>
                  {st.setting || "(empty)"}
                </div>
                <div style={{ fontSize: 11, color: s.colors.muted, marginTop: 2 }}>{st.short_desc}</div>
              </div>
            ))
          ) : (
            <div style={{ color: s.colors.muted, fontSize: 12 }}>No additional settings found</div>
          )}
        </div>
      </div>
    </div>
  );
}
