import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "pgverse — Dashboard",
  description: "PostgreSQL-only microservices observability dashboard",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif" }}>
        <nav
          style={{
            padding: "12px 24px",
            borderBottom: "1px solid #e2e8f0",
            display: "flex",
            gap: "24px",
            background: "#1a1a2e",
            color: "#e2e8f0",
          }}
        >
          <strong style={{ fontSize: "18px" }}>pgverse</strong>
          <a href="/" style={{ color: "#94a3b8", textDecoration: "none" }}>
            Pipeline
          </a>
          <a
            href="/articles"
            style={{ color: "#94a3b8", textDecoration: "none" }}
          >
            Articles
          </a>
          <a
            href="/queues"
            style={{ color: "#94a3b8", textDecoration: "none" }}
          >
            Queues
          </a>
          <a
            href="/search"
            style={{ color: "#94a3b8", textDecoration: "none" }}
          >
            Search
          </a>
          <a
            href="/graph"
            style={{ color: "#94a3b8", textDecoration: "none" }}
          >
            Graph
          </a>
          <a
            href="/metrics"
            style={{ color: "#94a3b8", textDecoration: "none" }}
          >
            Metrics
          </a>
          <a
            href="/performance"
            style={{ color: "#94a3b8", textDecoration: "none" }}
          >
            Queries
          </a>
          <a
            href="/audit"
            style={{ color: "#94a3b8", textDecoration: "none" }}
          >
            Audit
          </a>
          <a
            href="/system"
            style={{ color: "#94a3b8", textDecoration: "none" }}
          >
            System
          </a>
        </nav>
        <main style={{ padding: "24px" }}>{children}</main>
      </body>
    </html>
  );
}
