export default function PipelinePage() {
  return (
    <div>
      <h1>Pipeline Overview</h1>
      <p style={{ color: "#64748b" }}>
        Real-time flow visualization showing articles moving through stages.
      </p>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, 1fr)",
          gap: "16px",
          marginTop: "24px",
        }}
      >
        {["Ingestion", "Enrichment", "Graph", "Scheduler", "Analytics"].map(
          (stage) => (
            <div
              key={stage}
              style={{
                padding: "24px",
                border: "1px solid #e2e8f0",
                borderRadius: "8px",
                textAlign: "center",
              }}
            >
              <h3>{stage}</h3>
              <p style={{ color: "#94a3b8", fontSize: "14px" }}>
                Placeholder — Phase 5
              </p>
            </div>
          ),
        )}
      </div>
    </div>
  );
}
