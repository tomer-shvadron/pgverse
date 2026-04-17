/** API base URLs — read from env or default to localhost */
export const API = {
  ingestion: process.env["NEXT_PUBLIC_INGESTION_URL"] ?? "http://localhost:3001",
  analytics: process.env["NEXT_PUBLIC_ANALYTICS_URL"] ?? "http://localhost:3005",
  graph: process.env["NEXT_PUBLIC_GRAPH_URL"] ?? "http://localhost:3003",
  scheduler: process.env["NEXT_PUBLIC_SCHEDULER_URL"] ?? "http://localhost:3004",
} as const;

/** Typed fetch wrapper that returns JSON or throws */
export async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}
