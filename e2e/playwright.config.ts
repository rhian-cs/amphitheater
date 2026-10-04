import { defineConfig } from "@playwright/test";

/**
 * Real-browser e2e (task 2e) against the *served build*: root
 * `test:e2e` builds shared → server → client first, then this config
 * boots the built server (static serving on) on a dedicated port.
 * Port 4318: out of the dev pair's way (3000/5173 are long-lived here).
 */
const PORT = Number(process.env.E2E_PORT ?? 4318);

export default defineConfig({
  testDir: "test",
  timeout: 30_000,
  fullyParallel: true,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
  },
  webServer: {
    command: "pnpm --filter @amphi/server start",
    url: `http://127.0.0.1:${PORT}/api/health`,
    env: { PORT: String(PORT), HOST: "127.0.0.1", LOG_LEVEL: "warn" },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
