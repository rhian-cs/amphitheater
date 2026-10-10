import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Tables of the METRICS database — separate from the app database's
 * schema (own file, own migration chain via drizzle.metrics.config.ts):
 * high-churn measurements, disposable in backups, never mixed into
 * the account data. Network history lives here today; further metric
 * families join it. Written by `src/netHistory.ts`.
 */

/**
 * Network history (phase 2): per-room traffic samples + room
 * lifetimes, written by the sampler in `src/netHistory.ts`. Raw epoch
 * ms (not timestamp mode): these are time-series numbers, not Dates.
 */
export const networkSample = sqliteTable(
  "network_sample",
  {
    /** Sampler tick time in epoch ms. */
    t: integer("t").notNull(),
    roomId: text("room_id").notNull(),
    /** Server-received bytes (send transports) over the tick. */
    inBytes: integer("in_bytes").notNull(),
    /** Server-sent bytes (recv transports) over the tick. */
    outBytes: integer("out_bytes").notNull(),
    peers: integer("peers").notNull(),
  },
  (table) => [primaryKey({ columns: [table.t, table.roomId] })],
);

export const roomSession = sqliteTable("room_session", {
  roomId: text("room_id").primaryKey(),
  startedAt: integer("started_at").notNull(),
  /** Null while the room is live; set at reap, shutdown, or boot recovery. */
  endedAt: integer("ended_at"),
});
