import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "pgverse — Dashboard",
  description: "PostgreSQL-only microservices observability dashboard",
};

const navLinks = [
  { href: "/", label: "Pipeline" },
  { href: "/articles", label: "Articles" },
  { href: "/queues", label: "Queues" },
  { href: "/search", label: "Search" },
  { href: "/graph", label: "Graph" },
  { href: "/metrics", label: "Metrics" },
  { href: "/performance", label: "Queries" },
  { href: "/audit", label: "Audit" },
  { href: "/observability", label: "Observability" },
  { href: "/system", label: "System" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
          background: "#0f172a",
          color: "#e2e8f0",
          minHeight: "100vh",
        }}
      >
        <nav
          style={{
            padding: "12px 24px",
            borderBottom: "1px solid #1e293b",
            display: "flex",
            alignItems: "center",
            gap: 20,
            background: "#1e293b",
          }}
        >
          <strong style={{ fontSize: 18, color: "#38bdf8", marginRight: 8 }}>pgverse</strong>
          {navLinks.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              style={{
                color: "#94a3b8",
                textDecoration: "none",
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              {label}
            </a>
          ))}
        </nav>
        <main style={{ padding: 24 }}>{children}</main>
      </body>
    </html>
  );
}
