import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { sql, type SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { env } from "@/server/env";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export * as t from "./schema";

const store = globalThis as unknown as { __oamDb?: Promise<Db> };

/** Opens the database once per process, applies migrations and seeds first-run data. */
export function getDb(): Promise<Db> {
  store.__oamDb ??= open().catch((error) => {
    store.__oamDb = undefined;
    throw error;
  });
  return store.__oamDb;
}

async function open(): Promise<Db> {
  const migrationsFolder = path.join(process.cwd(), "drizzle");
  let db: Db;
  if (env.databaseUrl) {
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const pg = drizzle(env.databaseUrl, { schema });
    // One instance migrates at a time when several start together.
    const lock = await pg.$client.connect();
    try {
      await lock.query("select pg_advisory_lock(727001)");
      await lock.query("create extension if not exists vector");
      await migrate(pg, { migrationsFolder });
      db = pg as unknown as Db;
      const { seed } = await import("@/server/seed");
      await seed(db);
    } finally {
      await lock.query("select pg_advisory_unlock(727001)").catch(() => {});
      lock.release();
    }
    return db;
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { vector } = await import("@electric-sql/pglite-pgvector");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const inMemory = env.dataDir === "memory";
  if (!inMemory) mkdirSync(env.dataDir, { recursive: true });
  const client = new PGlite({ dataDir: inMemory ? "memory://" : path.join(env.dataDir, "pglite"), extensions: { vector } });
  await client.exec("create extension if not exists vector");
  const lite = drizzle(client, { schema });
  await migrate(lite, { migrationsFolder });
  db = lite as unknown as Db;
  const { seed } = await import("@/server/seed");
  await seed(db);
  return db;
}

/** Runs raw SQL and returns typed rows on either driver. */
export async function queryRows<T>(db: Db, query: SQL): Promise<T[]> {
  const result = (await db.execute(query)) as unknown as { rows: T[] };
  return result.rows;
}
export { sql };
