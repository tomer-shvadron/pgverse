"use client";

import { useEffect, useState, useCallback } from "react";
import { API, apiFetch } from "@/lib/api";
import * as s from "@/lib/styles";

interface QueueStat {
  queue: string;
  depth: number;
  archived: number;
}

export default function QueuesPage() {
  const [queues, setQueues] = useState<QueueStat[]>([]);
  const [history, setHistory] = useState<{ time: string; queues: QueueStat[] }[]>([]);
  const [lastRefresh, setLastRefresh] = useState("");

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: QueueStat[] }>(`${API.analytics}/api/metrics/queue`);
      setQueues(res.data);
      setHistory((prev) => [...prev.slice(-59), { time: new Date().toLocaleTimeString(), queues: res.data }]);
      setLastRefresh(new Date().toLocaleTimeString());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), 3_000);
    return () => clearInterval(id);
  }, [refresh]);

  const queueColors: Record<string, string> = {
    fetch_requests: s.colors.accent,
    article_processing: s.colors.green,
    graph_processing: s.colors.purple,
  };

  return (
    <div style={s.pageContainer}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <div>
          <h1 style={s.heading}>Queue Monitor</h1>
          <p style={s.subheading}>pgmq queue depths and throughput</p>
        </div>
        <span style={{ fontSize: 12, color: s.colors.muted }}>Auto-refresh 3s {lastRefresh && `| ${lastRefresh}`}</span>
      </div>

      {/* Queue cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginBottom: 24 }}>
        {queues.map((q) => {
          const color = queueColors[q.queue] ?? s.colors.muted;
          return (
            <div key={q.queue} style={{ ...s.card, borderTop: `3px solid ${color}` }}>
              <div style={{ fontSize: 13, color: s.colors.muted, marginBottom: 4 }}>{q.queue.replace(/_/g, " ")}</div>
              <div style={{ display: "flex", gap: 24 }}>
                <div>
                  <div style={{ fontSize: 36, fontWeight: 700, color: q.depth > 0 ? s.colors.yellow : s.colors.green }}>
                    {q.depth}
                  </div>
                  <div style={{ fontSize: 11, color: s.colors.muted }}>pending</div>
                </div>
                <div>
                  <div style={{ fontSize: 36, fontWeight: 700, color: s.colors.muted }}>{q.archived}</div>
                  <div style={{ fontSize: 11, color: s.colors.muted }}>archived</div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Sparkline-like history (text-based) */}
      <div style={s.card}>
        <h3 style={{ margin: "0 0 12px", fontSize: 16 }}>Depth History (last {history.length} samples)</h3>
        {queues.map((q) => {
          const depths = history.map((h) => h.queues.find((hq) => hq.queue === q.queue)?.depth ?? 0);
          const max = Math.max(...depths, 1);
          return (
            <div key={q.queue} style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 13, color: s.colors.muted, marginBottom: 4 }}>{q.queue.replace(/_/g, " ")}</div>
              <div style={{ display: "flex", alignItems: "flex-end", gap: 1, height: 40 }}>
                {depths.map((d, i) => (
                  <div
                    key={i}
                    style={{
                      width: 6,
                      height: Math.max(2, (d / max) * 40),
                      background: queueColors[q.queue] ?? s.colors.muted,
                      borderRadius: 1,
                      opacity: 0.4 + (i / depths.length) * 0.6,
                    }}
                    title={`${history[i]?.time}: ${d}`}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
