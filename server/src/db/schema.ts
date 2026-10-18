import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Better Auth's storage contract in Drizzle form (core tables + the
 * columns the `username` and `admin` plugins add). Field names and
 * types follow the upstream schema docs; our auth-flow tests are the
 * contract check — if this drifts from the runtime's expectations,
 * sign-up/sign-in fail loudly.
 */

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" })
    .notNull()
    .default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  // username plugin: normalized login handle + display form
  username: text("username").unique(),
  displayUsername: text("display_username"),
  // admin plugin
  role: text("role").notNull().default("user"),
  banned: integer("banned", { mode: "boolean" }).default(false),
  banReason: text("ban_reason"),
  banExpires: integer("ban_expires", { mode: "timestamp_ms" }),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  // admin plugin: set when an admin is impersonating this session's user
  impersonatedBy: text("impersonated_by"),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", {
    mode: "timestamp_ms",
  }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", {
    mode: "timestamp_ms",
  }),
  scope: text("scope"),
  // password credential (hash — never plaintext)
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * ROOM1: room identity + TTL bookkeeping, so a deploy doesn't kill
 * rooms. Deliberately NOT persisted: peers/rosters (clients rejoin
 * and re-announce) and media state (mediasoup objects are processes).
 * Times are plain epoch-ms integers (not `timestamp_ms` Dates) — the
 * registry speaks numbers; the metrics schema set this precedent.
 */
export const room = sqliteTable("room", {
  id: text("id").primaryKey(),
  createdAt: integer("created_at").notNull(),
  ttlMs: integer("ttl_ms").notNull(),
  /** Re-armed every time the room empties; the reaper only takes
   *  empty rooms. Restores drop rows already past this. */
  expiresAt: integer("expires_at").notNull(),
  /** True while the room has peers. A true row at boot = occupied at
   *  shutdown → restore re-arms the TTL fresh (a deploy must not reap
   *  a room whose stale expiry predates the shutdown). */
  occupied: integer("occupied", { mode: "boolean" })
    .notNull()
    .default(false),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
});
