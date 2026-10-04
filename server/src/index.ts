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

const app = await buildApp({ allowedOrigins: extraOriginsFromEnv(), auth, db });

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
