import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, bearer, username } from "better-auth/plugins";
import { and, count, eq, notExists, sql } from "drizzle-orm";
import { syntheticEmail } from "@amphi/shared/names";
import type { Db } from "./db/connection.js";
import {
  account,
  session as sessionTable,
  user as userTable,
  verification,
} from "./db/schema.js";
import { DESKTOP_ALLOWED_ORIGINS, DEV_ALLOWED_ORIGINS } from "./origins.js";

/** Users in the database — drives closed registration and first-user-is-admin. */
async function countUsers(db: Db): Promise<number> {
  const [row] = await db.select({ value: count() }).from(userTable);

  return row?.value ?? 0;
}

/** AMPHI_TRUSTED_PROXIES env: comma-separated proxy IPs, empty = unset. */
export function trustedProxiesFromEnv(
  raw: string | undefined = process.env.AMPHI_TRUSTED_PROXIES,
): string[] {
  return (raw ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function createAuth(
  db: Db,
  options: { allowedOrigins?: readonly string[] } = {},
) {
  // Better Auth signs session cookies with this; dev may run without one,
  // production must not boot silently signing with a default.
  const secret = process.env.BETTER_AUTH_SECRET;

  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET is required in production");
  }

  return betterAuth({
    secret,
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: userTable,
        session: sessionTable,
        account,
        verification,
      },
    }),
    emailAndPassword: { enabled: true },
    // 3f: bearer() so non-cookie clients (the desktop app is a
    // different origin — cookies can't cross) authenticate with the
    // session token in the Authorization header. It also surfaces the
    // token in a set-auth-token response header on sign-in, which is
    // how a cross-origin client obtains it in the first place. Ships
    // in better-auth core — no new dependency. Session lifetime stays
    // at the Better Auth default (7 days): the desktop re-signs-in
    // when it lapses rather than us stretching expiry for every
    // session, web included.
    plugins: [username(), admin(), bearer()],
    trustedOrigins: [
      ...DEV_ALLOWED_ORIGINS,
      ...DESKTOP_ALLOWED_ORIGINS,
      ...(options.allowedOrigins ?? []),
    ],
    // Behind a reverse proxy (the deployment shape — Caddy on the
    // host), better-auth cannot see real client IPs and warns that
    // rate limiting degrades to ONE shared bucket for everyone.
    // Naming the proxy (AMPHI_TRUSTED_PROXIES, comma-separated IPs)
    // switches it to X-Forwarded-For. Unset in dev — direct
    // connections need nothing forwarded.
    ...(trustedProxiesFromEnv().length > 0
      ? {
          advanced: {
            ipAddress: {
              ipAddressHeaders: ["x-forwarded-for"],
              trustedProxies: trustedProxiesFromEnv(),
            },
          },
        }
      : {}),
    hooks: {
      // 1.7.x takes a single always-matched function (the {matcher,
      // handler} array shape is plugin-only). The hook context type
      // lags the runtime — path and body exist, the types don't say —
      // so take unknown and narrow (behavior is pinned by tests).
      before: async (rawCtx: unknown) => {
        const ctx = rawCtx as {
          path: string;
          body: { username?: string; email?: string } | undefined;
        };

        if (ctx.path !== "/sign-up/email") {
          return;
        }

        // Closed registration (3b/3c): the only self-serve account
        // is the very first one, which bootstraps the administrator.
        // Best-effort gate: two sign-ups in flight together can both
        // pass it (audit L4 — the count happens before either insert),
        // so a racer can mint ONE stray plain account, never an admin
        // (the atomic claim in the create hook). The operator removes
        // strays; that residual is accepted and documented.
        if ((await countUsers(db)) > 0) {
          throw new APIError("FORBIDDEN", {
            message: "registration is closed",
          });
        }

        if (ctx.body?.username) {
          ctx.body.email = syntheticEmail(ctx.body.username);
        }
      },
    },
    databaseHooks: {
      user: {
        create: {
          // First-user-is-admin (3c) — an atomic CLAIM, not the
          // count-then-stamp this replaces (audit L4). Counting could
          // in principle mint two admins; on this stack it never
          // actually could (the stamp→insert chain runs on one
          // synchronous connection and only interleaves at macrotask
          // boundaries, where the count is already current) — but
          // that safety was incidental, an accident of event-loop
          // scheduling and the sync driver. The claim makes the
          // invariant structural: one statement, "me, and only if no
          // admin exists" — correct under any await chain, any
          // driver. Runs after the row exists; admin-created users
          // can never claim (an admin already exists — that's who's
          // creating them); sessions read role fresh from this table,
          // so nothing downstream observes a stale value.
          after: async (created) => {
            await db
              .update(userTable)
              .set({ role: "admin" })
              .where(
                and(
                  eq(userTable.id, created.id),
                  notExists(
                    db
                      .select({ one: sql`1` })
                      .from(userTable)
                      .where(eq(userTable.role, "admin")),
                  ),
                ),
              );
          },
        },
      },
    },
  });
}

/** The fully-inferred instance type (plugin APIs and fields included). */
export type Auth = ReturnType<typeof createAuth>;
