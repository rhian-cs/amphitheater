import { defineConfig } from "@playwright/test";
import { PORT, webServer } from "./webServer";

/**
 * Real-browser e2e against the *served build*: root `test:e2e` builds
 * shared → server → client first, then this config boots the built
 * server via the shared webServer block (e2e/webServer.ts — the
 * throwaway-DB story lives there). Every run is a fresh instance whose
 * first account (created by test/setup.ts) is the administrator —
 * exactly the deployment story task 3c describes.
 */
export default defineConfig({
  testDir: "test",
  timeout: 30_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
  },
  webServer,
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
