import path from "node:path";
import { defineConfig } from "@playwright/test";

/**
 * Real-browser e2e against the *served build*: root `test:e2e` builds
 * shared → server → client first, then this config boots the built
 * server (static serving on) on a dedicated port. Port 4318 stays out
 * of the dev pair's way (3000/5173 are long-lived here).
 *
 * Every run gets a throwaway database: the whole suite assumes a fresh
 * instance whose first account (created by test/setup.ts) is the
 * administrator — exactly the deployment story task 3c describes. The
 * wipe lives in the webServer command on purpose: Playwright loads this
 * config module in every worker too, so anything side-effectful at the
 * top level runs mid-suite (it once deleted the live database out from
 * under the server).
 */
const PORT = Number(process.env.E2E_PORT ?? 4318);
const DB_PATH = path.resolve(".tmp/e2e.db");

export default defineConfig({
  testDir: "test",
  timeout: 30_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
  },
  webServer: {
    command: `rm -f "${DB_PATH}" && pnpm --filter @amphi/server start`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    env: {
      PORT: String(PORT),
      HOST: "127.0.0.1",
      LOG_LEVEL: "warn",
      BETTER_AUTH_SECRET: "e2e-throwaway-secret-not-used-anywhere-else-42",
      AMPHI_DB_PATH: DB_PATH,
    },
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [
    {
      name: "setup",
      testMatch: /setup\.ts/,
    },
    {
      name: "main",
      testMatch: /.*\.test\.ts/,
      dependencies: ["setup"],
      use: {
        storageState: ".auth/admin.json",
      },
    },
  ],
});
