import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { drizzle } from "drizzle-orm/node-sqlite";
import { migrate } from "drizzle-orm/node-sqlite/migrator";

/** Committed migrations (drizzle-kit generate); applied on every boot. */
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../drizzle", import.meta.url),
);

/** Default file lives outside the package so rebuilds keep the data. */
const DEFAULT_DB_PATH = fileURLToPath(
  new URL("../../../data/amphi.db", import.meta.url),
);

export type Db = NodeSQLiteDatabase<Record<string, never>>;

export function createDb(sqlite: DatabaseSync): Db {
  // v1: drizzle()'s `schema` key is for relations (RQB) only; auth
  // queries go through tables directly, so a bare client is all we need.
  return drizzle({ client: sqlite });
}

/**
 * Opens the SQLite database and brings it up to the latest committed
 * migration. `:memory:` gives each test run a throwaway database.
 */
export function openDatabase(
  path: string = process.env.AMPHI_DB_PATH ?? DEFAULT_DB_PATH,
): { db: Db; sqlite: DatabaseSync } {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }

  const sqlite = new DatabaseSync(path);

  // SQLite ships with FK enforcement off; our cascades (user →
  // sessions/accounts) are load-bearing for account deletion.
  sqlite.exec("PRAGMA foreign_keys = ON;");

  const db = createDb(sqlite);

  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

  return { db, sqlite };
}
