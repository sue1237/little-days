import pg from "pg";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { readFile, mkdir } from "node:fs/promises";
const url = process.env.DATABASE_URL;
await mkdir("data", { recursive: true });
export const db = url
  ? new pg.Pool({ connectionString: url })
  : new PGlite(process.env.LOCAL_DB || "data/postgres");
export type SqlValue = string | number | boolean | null;
type Client = pg.Pool | pg.PoolClient | PGlite | Transaction;
export async function query<Row extends object = Record<string, unknown>>(
  sql: string,
  args: SqlValue[] = [],
  client: Client = db,
): Promise<Row[]> {
  if (client instanceof pg.Pool || "release" in client)
    return (await client.query<Row>(sql, args)).rows;
  return (await client.query<Row>(sql, args)).rows;
}
export async function transaction<T>(
  fn: (client: pg.PoolClient | Transaction) => Promise<T>,
): Promise<T> {
  if (db instanceof PGlite) return db.transaction(fn);
  const c = await db.connect();
  try {
    await c.query("begin");
    const result = await fn(c);
    await c.query("commit");
    return result;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
const migration = await readFile(
  new URL("../db/001.sql", import.meta.url),
  "utf8",
);
if (db instanceof PGlite) await db.exec(migration);
else await db.query(migration);
export const close = () => (db instanceof PGlite ? db.close() : db.end());
