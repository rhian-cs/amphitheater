import { defineConfig } from "@playwright/test";
import { webServer } from "./webServer";

/**
 * Electron-desktop e2e: launches the real shell (desktop/dist) against
 * the same throwaway-instance webServer as the browser suite. Separate
 * config and a separate root script (`test:e2e:desktop`) on purpose —
 * headless ozone segfaults on the dev box, so these tests open a REAL
 * window that flashes on the display; they're run deliberately, not as
 * part of every gate.
 *
 * No setup project: the first-run flow this suite proves is pre-auth.
 */
export default defineConfig({
  testDir: "test",
  timeout: 60_000,
  // Don't inherit the browser suite's storageState/baseURL — the shell
  // carries its own origin (app://shell) and its own auth story.
  use: {},
  webServer,
  projects: [
    {
      name: "desktop",
      testMatch: /desktop\.e2e\.ts/,
    },
  ],
});
