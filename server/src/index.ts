import { createAuth } from "./auth.js";
import { buildApp } from "./app.js";
import { openDatabase } from "./db/connection.js";
import { extraOriginsFromEnv } from "./origins.js";

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";

// One database for the process: opened, migrated, then handed to auth
// (whose sessions/users live there) and the app.
const { db, sqlite } = openDatabase();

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

const app = await buildApp({
  allowedOrigins: extraOriginsFromEnv(),
  auth,
  db,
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
  "db: open, migrations applied",
);

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err);
  sqlite.close();
  process.exit(1);
}
