import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "./schema";

// Common database type that fits both the Neon (production) and PGlite (test) drivers.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgDatabase<any, typeof schema>;

let dbPromise: Promise<Db> | null = null;

async function createDb(): Promise<Db> {
  if (process.env.NODE_ENV === "test" || process.env.USE_PGLITE === "1") {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const client = new PGlite();
    const db = drizzle(client, { schema }) as unknown as Db;
    const { pushSchema } = await import("drizzle-kit/api");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { apply } = await pushSchema(schema, db as any);
    await apply();
    return db;
  }
  const { neon } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-http");
  const sql = neon(process.env.DATABASE_URL!);
  return drizzle(sql, { schema }) as unknown as Db;
}

export function getDb(): Promise<Db> {
  if (!dbPromise) dbPromise = createDb();
  return dbPromise;
}
