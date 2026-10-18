import { createAuth } from "./auth.js";
import { buildApp } from "./app.js";
import {
  openAppDatabase,
  openMetricsDatabase,
} from "./db/connection.js";
import { resolveListenIps } from "./media/listenIps.js";
import { resolveRtcPortRange } from "./media/rtcPorts.js";
import { extraOriginsFromEnv } from "./origins.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";

// The app database: accounts and sessions.
const { db, sqlite } = openAppDatabase();

// The metrics database: network history today — retention-pruned,
// disposable in backups.
const { db: metricsDb, sqlite: metricsSqlite } = openMetricsDatabase();

const metricsRetentionMs =
  daysFromEnv("AMPHI_METRICS_RETENTION_DAYS") * 24 * 3600 * 1000;

const auth = createAuth(db, { allowedOrigins: extraOriginsFromEnv() });

// Media plane: RTC binds where the deployment needs it (Docker sets
// wildcards + announced public addresses; single or dual-stack;
// dev's unset = loopback default just works). Ports default to the
// firewall-friendly 40000–40100. Incoherent config crashes HERE at
// boot with the fix named, never mid-share.
const mediaListenIps = resolveListenIps(
  process.env.AMPHI_MEDIA_LISTEN_IPS,
  process.env.AMPHI_MEDIA_ANNOUNCED_IPS,
);
const rtcPortRange = resolveRtcPortRange(
  process.env.AMPHI_RTC_MIN_PORT,
  process.env.AMPHI_RTC_MAX_PORT,
);

function numberFromEnv(name: string): number | undefined {
  const value = process.env[name];

  if (value === undefined || value === "") return undefined;

  return Number(value);
}

/** Whole days, defaulting to `fallback` (invalid values fall back too —
 *  a typo must not silently zero out retention). */
function daysFromEnv(
  name: string,
  fallback = 14,
): number {
  const value = numberFromEnv(name);

  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }

  return value;
}

const app = await buildApp({
  allowedOrigins: extraOriginsFromEnv(),
  auth,
  db,
  metricsDb,
  metricsRetentionMs,
  media: {
    listenIps: mediaListenIps,
    ...rtcPortRange,
  },
});

app.log.info(
  { listenIps: mediaListenIps, ...rtcPortRange },
  "media plane: ICE listen addresses + UDP port range",
);
app.log.info(
  { path: process.env.AMPHI_DB_PATH ?? "data/amphi.db" },
  "app db: open, migrations applied",
);
app.log.info(
  {
    path: process.env.AMPHI_METRICS_DB_PATH ?? "data/metrics.db",
    retentionDays: metricsRetentionMs / (24 * 3600 * 1000),
  },
  "metrics db: open, retention set",
);

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err);
  sqlite.close();
  metricsSqlite.close();
  process.exit(1);
}

// Task 11: graceful shutdown. Without this, SIGTERM (docker stop,
// systemd, a deploy) kills the process instantly — room sockets die
// mid-frame and clients can't tell a restart from a dead link. With
// it, app.close() runs the preClose sweep (every room socket gets
// server-restarting + close 4001) before the websocket plugin drains,
// all inside Docker's 10 s stop window. A second signal — someone
// really wants it down — takes the default hard-exit path.
let shuttingDown = false;

const shutdown = (signal: NodeJS.Signals): void => {
  if (shuttingDown) return;

  shuttingDown = true;
  app.log.info({ signal }, "server shutting down");

  void app.close().then(() => {
    sqlite.close();
    metricsSqlite.close();
    process.exit(0);
  });
};

process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
