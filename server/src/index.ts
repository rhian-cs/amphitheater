import { createAuth } from "./auth.js";
import { buildApp } from "./app.js";
import {
  openAppDatabase,
  openMetricsDatabase,
} from "./db/connection.js";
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
// 0.0.0.0 + an announced IP; dev's 127.0.0.1 default just works).
const mediaListenIp = process.env.AMPHI_MEDIA_LISTEN_IP;
const mediaAnnouncedIp = process.env.AMPHI_MEDIA_ANNOUNCED_IP;
const rtcMinPort = numberFromEnv("AMPHI_RTC_MIN_PORT");
const rtcMaxPort = numberFromEnv("AMPHI_RTC_MAX_PORT");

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
    ...(mediaListenIp !== undefined ? { listenIp: mediaListenIp } : {}),
    ...(mediaAnnouncedIp !== undefined
      ? { announcedIp: mediaAnnouncedIp }
      : {}),
    ...(rtcMinPort !== undefined ? { rtcMinPort } : {}),
    ...(rtcMaxPort !== undefined ? { rtcMaxPort } : {}),
  },
});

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
