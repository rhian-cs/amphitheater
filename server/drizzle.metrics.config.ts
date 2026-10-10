import { defineConfig } from "drizzle-kit";

// The metrics database is a separate SQLite file with its own
// migration chain (high-churn, retention-pruned, disposable in
// backups — the app database must not carry it). `db:generate:metrics`
// generates here; `db:generate` targets the app database's chain.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/metricsSchema.ts",
  out: "./drizzle-metrics",
  dbCredentials: {
    url: process.env.AMPHI_METRICS_DB_PATH ?? "data/metrics.db",
  },
});
