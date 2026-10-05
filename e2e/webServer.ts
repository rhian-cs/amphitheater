/**
 * The webServer block both e2e configs share (browser suite and the
 * Electron desktop suite): boot the built server — static serving on —
 * on 4318. Port 4318 stays out of the dev pair's way (3000/5173 are
 * long-lived here).
 *
 * Freshness comes from mktemp, NOT from deleting anything: the DB gets
 * a unique empty directory per run, so no pre-existing file is ever
 * removed — no wipe to misfire, no live database to delete out from
 * under anyone. Leftovers land in the OS temp dir, which the system
 * reaps.
 */
export const PORT = Number(process.env.E2E_PORT ?? 4318);

export const webServer = {
  command: `AMPHI_DB_PATH="$(mktemp -d)/amphi-e2e.db" pnpm --filter @amphi/server start`,
  url: `http://127.0.0.1:${PORT}/api/health`,
  env: {
    PORT: String(PORT),
    HOST: "127.0.0.1",
    LOG_LEVEL: "warn",
    BETTER_AUTH_SECRET: "e2e-throwaway-secret-not-used-anywhere-else-42",
  },
  reuseExistingServer: false,
  timeout: 30_000,
} as const;
