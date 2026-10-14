import type { DatabaseSync } from "node:sqlite";
import type { FastifyInstance } from "fastify";
import { buildApp, type AppOptions } from "../src/app.js";
import { createAuth, type Auth } from "../src/auth.js";
import {
  openAppDatabase,
  openMetricsDatabase,
  type Db,
} from "../src/db/connection.js";

export type TestApp = {
  app: FastifyInstance;
  db: Db;
  sqlite: DatabaseSync;
  metricsSqlite: DatabaseSync;
  auth: Auth;
};

/** Password the bootstrap helper signs admins in with. Tests that
 * need a raw bearer token (ws account joins, audit L3) reuse it. */
export const BOOTSTRAP_PASSWORD = "bootstrap-password-1";

/**
 * The production app shape against a throwaway in-memory database:
 * auth and db always wired, so the app is never tested half-built.
 *
 * Lifecycle: every call opens a fresh private `:memory:` sqlite —
 * migrations run at open (~1 ms), nothing ever touches disk, and the
 * database dies with its DatabaseSync handle when the test closes
 * `sqlite` (or is collected). "Clearing" never happens because each
 * app starts virgin.
 */
export async function buildTestApp(
  opts: Partial<AppOptions> = {},
): Promise<TestApp> {
  const { db, sqlite } = openAppDatabase(":memory:");
  const { db: metricsDb, sqlite: metricsSqlite } = openMetricsDatabase(
    ":memory:",
  );
  const auth = createAuth(db);
  const app = await buildApp({ ...opts, auth, db, metricsDb });

  return { app, db, sqlite, metricsSqlite, auth };
}

/**
 * First-user bootstrap (3c): creates the administrator on a fresh
 * instance and signs them in. Returns the session cookie to pass as
 * `{ cookie }` headers on authenticated requests.
 */
export async function bootstrapAdmin(
  app: FastifyInstance,
  username = "root",
): Promise<string> {
  await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: { username, password: BOOTSTRAP_PASSWORD, name: "Root" },
  });

  const signIn = await app.inject({
    method: "POST",
    url: "/api/auth/sign-in/username",
    payload: { username, password: BOOTSTRAP_PASSWORD },
  });

  const setCookie = signIn.headers["set-cookie"] as
    | string
    | string[]
    | undefined;
  const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;

  return (first ?? "").split(";")[0] ?? "";
}
