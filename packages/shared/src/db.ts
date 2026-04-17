import postgres from "postgres";

export interface DbConfig {
  connectionString?: string;
  host?: string;
  port?: number;
  database?: string;
  username?: string;
  password?: string;
  maxConnections?: number;
}

const DEFAULT_CONFIG: DbConfig = {
  host: "localhost",
  port: 6432, // PgBouncer port
  database: "pgverse",
  username: "pgverse",
  password: "pgverse",
  maxConnections: 10,
};

export function createDb(config: DbConfig = {}): postgres.Sql {
  const merged = { ...DEFAULT_CONFIG, ...config };

  if (merged.connectionString) {
    return postgres(merged.connectionString, {
      max: merged.maxConnections ?? 10,
    });
  }

  return postgres({
    host: merged.host,
    port: merged.port,
    database: merged.database,
    username: merged.username,
    password: merged.password,
    max: merged.maxConnections ?? 10,
  });
}

export function getDbConfigFromEnv(): DbConfig {
  const connectionString = process.env["DATABASE_URL"];
  if (connectionString) {
    return { connectionString };
  }

  return {
    host: process.env["DB_HOST"] ?? DEFAULT_CONFIG.host,
    port: Number(process.env["DB_PORT"] ?? DEFAULT_CONFIG.port),
    database: process.env["DB_NAME"] ?? DEFAULT_CONFIG.database,
    username: process.env["DB_USER"] ?? DEFAULT_CONFIG.username,
    password: process.env["DB_PASSWORD"] ?? DEFAULT_CONFIG.password,
    maxConnections: Number(
      process.env["DB_MAX_CONNECTIONS"] ?? DEFAULT_CONFIG.maxConnections,
    ),
  };
}
