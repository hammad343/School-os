// School OS — Postgres client (Drizzle + node-postgres).
// Importing this file never connects; getDb() throws a clear error when
// DATABASE_URL is missing so pages can render a "not configured" state.
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

let pool: Pool | null = null;

export function hasDb(): boolean {
  return !!process.env.DATABASE_URL;
}

export function getDb(): NodePgDatabase<typeof schema> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!pool) {
    pool = new Pool({ connectionString: url, max: 10 });
  }
  return drizzle(pool, { schema });
}
