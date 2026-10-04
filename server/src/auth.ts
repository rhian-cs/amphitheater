import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, username } from "better-auth/plugins";
import { count } from "drizzle-orm";
import { syntheticEmail } from "@amphi/shared/names";
import type { Db } from "./db/connection.js";
import {
  account,
  session as sessionTable,
  user as userTable,
  verification,
} from "./db/schema.js";
import { DEV_ALLOWED_ORIGINS } from "./origins.js";

/** Users in the database — drives closed registration and first-user-is-admin. */
async function countUsers(db: Db): Promise<number> {
  const [row] = await db.select({ value: count() }).from(userTable);

  return row?.value ?? 0;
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
    plugins: [username(), admin()],
    trustedOrigins: [...DEV_ALLOWED_ORIGINS, ...(options.allowedOrigins ?? [])],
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
          before: async (newUser) => {
            // First-user-is-admin (3c). Server-side only: the role can
            // never arrive from a request body.
            if ((await countUsers(db)) === 0) {
              return { data: { ...newUser, role: "admin" } };
            }

            return { data: newUser };
          },
        },
      },
    },
  });
}

/** The fully-inferred instance type (plugin APIs and fields included). */
export type Auth = ReturnType<typeof createAuth>;
