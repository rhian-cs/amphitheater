import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import { drizzle } from "drizzle-orm/node-sqlite";
import { migrate } from "drizzle-orm/node-sqlite/migrator";

/** Committed migrations (drizzle-kit generate); applied on every boot. */
const APP_MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../drizzle", import.meta.url),
);

/** The metrics database's own migration chain. */
const METRICS_MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../drizzle-metrics", import.meta.url),
);

/** Default files live outside the package so rebuilds keep the data. */
const DEFAULT_APP_DB_PATH = fileURLToPath(
  new URL("../../../data/amphi.db", import.meta.url),
);
const DEFAULT_METRICS_DB_PATH = fileURLToPath(
  new URL("../../../data/metrics.db", import.meta.url),
);;

export type Db = NodeSQLiteDatabase<Record<string, never>>;

export function createDb(sqlite: DatabaseSync): Db {
  // v1: drizzle()'s `schema` key is for relations (RQB) only; auth
  // queries go through tables directly, so a bare client is all we need.
  return drizzle({ client: sqlite });
}

/**
 * The app database: accounts and sessions — the data that matters.
 * `AMPHI_DB_PATH` moves it; `:memory:` gives each test run a
 * throwaway database.
 */
export function openAppDatabase(
  path: string = process.env.AMPHI_DB_PATH ?? DEFAULT_APP_DB_PATH,
): { db: Db; sqlite: DatabaseSync } {
  return openSqliteAt(path, APP_MIGRATIONS_FOLDER);
}

/**
 * The metrics database: high-churn, retention-pruned measurements
 * (network history today) — disposable in backups by design. Fully
 * independent of the app database: own file, own migration chain,
 * own `AMPHI_METRICS_DB_PATH`; neither knows the other's location.
 */
export function openMetricsDatabase(
  path: string = process.env.AMPHI_METRICS_DB_PATH ??
    DEFAULT_METRICS_DB_PATH,
): { db: Db; sqlite: DatabaseSync } {
  return openSqliteAt(path, METRICS_MIGRATIONS_FOLDER);
}

/** Open, migrate, return — the shape both databases share. */
function openSqliteAt(
  path: string,
  migrationsFolder: string,
): { db: Db; sqlite: DatabaseSync } {
  ensureDirectory(path);

  const sqlite = new DatabaseSync(path);
  const db = createDb(sqlite);

  migrate(db, { migrationsFolder });

  return { db, sqlite };
}

function ensureDirectory(path: string): void {
  if (existsSync(path)) return;

  mkdirSync(dirname(path), { recursive: true });
}
