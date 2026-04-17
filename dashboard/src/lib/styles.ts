import type { CSSProperties } from "react";

/** Shared colour palette (dark theme) */
export const colors = {
  bg: "#0f172a",
  card: "#1e293b",
  cardBorder: "#334155",
  text: "#e2e8f0",
  muted: "#94a3b8",
  accent: "#38bdf8",
  green: "#4ade80",
  red: "#f87171",
  yellow: "#facc15",
  purple: "#a78bfa",
} as const;

/** Reusable CSS-in-JS snippets */
export const card: CSSProperties = {
  padding: 20,
  background: colors.card,
  border: `1px solid ${colors.cardBorder}`,
  borderRadius: 8,
};

export const heading: CSSProperties = {
  margin: "0 0 4px",
  fontSize: 24,
  color: colors.text,
};

export const subheading: CSSProperties = {
  margin: "0 0 20px",
  fontSize: 14,
  color: colors.muted,
};

export const table: CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: 14,
};

export const th: CSSProperties = {
  textAlign: "left",
  padding: "8px 12px",
  borderBottom: `1px solid ${colors.cardBorder}`,
  color: colors.muted,
  fontWeight: 600,
  fontSize: 12,
  textTransform: "uppercase",
  letterSpacing: "0.05em",
};

export const td: CSSProperties = {
  padding: "8px 12px",
  borderBottom: `1px solid ${colors.cardBorder}`,
  color: colors.text,
};

export const badge = (color: string): CSSProperties => ({
  display: "inline-block",
  padding: "2px 8px",
  borderRadius: 12,
  fontSize: 12,
  fontWeight: 600,
  background: `${color}22`,
  color,
});

export const input: CSSProperties = {
  padding: "8px 12px",
  border: `1px solid ${colors.cardBorder}`,
  borderRadius: 6,
  background: colors.bg,
  color: colors.text,
  fontSize: 14,
  outline: "none",
};

export const button: CSSProperties = {
  padding: "8px 16px",
  border: "none",
  borderRadius: 6,
  background: colors.accent,
  color: "#0f172a",
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
};

export const pageContainer: CSSProperties = {
  maxWidth: 1400,
  margin: "0 auto",
};
