import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * ROOM6: the deploy story, against servers THIS test owns. The suite's
 * webServer (4318) can't be killed from inside a test — so this file
 * boots its own instance on 4320 with its own throwaway database and
 * SIGTERMs it like a `docker stop` would: graceful close, the
 * server-restarting sweep, then a fresh process over the SAME database
 * file (ROOM1's persistence is what makes the room link survive).
 *
 * What must hold when the dust settles — the maintainer's original
 * motivation, verbatim: both the streamer and a viewer ride out the
 * restart and pick the stream back up when the server returns.
 */

const RESTART_PORT = 4320;
const ORIGIN = `http://127.0.0.1:${RESTART_PORT}`;
const SERVER_DIR = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../server",
);

/** Boots the built server over the given database. Same env shape as
 * e2e/webServer.ts — the throwaway secret is per-process, not sacred. */
async function bootServer(dbDir: string): Promise<ChildProcess> {
  const child = spawn("node", ["dist/index.js"], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(RESTART_PORT),
      HOST: "127.0.0.1",
      LOG_LEVEL: "warn",
      BETTER_AUTH_SECRET: "e2e-restart-throwaway-secret",
      AMPHI_DB_PATH: join(dbDir, "amphi.db"),
      AMPHI_METRICS_DB_PATH: join(dbDir, "metrics.db"),
    },
    stdio: "ignore",
  });

  await waitHealthy(child);

  return child;
}

async function waitHealthy(child: ChildProcess): Promise<void> {
  const deadline = Date.now() + 30_000;

  while (Date.now() < deadline) {
    // A dead child must never be mistaken for a healthy server —
    // a leftover process on the port could answer health for it
    // (found the hard way).
    if (child.exitCode !== null) {
      throw new Error(
        `server died at boot (exit ${child.exitCode}) — is ${ORIGIN} already taken?`,
      );
    }

    try {
      const reply = await fetch(`${ORIGIN}/api/health`);

      if (reply.ok) return;
    } catch {
      // Not up yet — keep polling.
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  throw new Error("server never became healthy");
}

/** SIGTERM, then the exit the graceful path promises (sweep, media
 * teardown). A hard kill only if the promise is broken. */
async function stopServer(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;

  const exited = new Promise<void>((resolve) => {
    child.once("exit", () => resolve());
  });

  child.kill("SIGTERM");

  const timer = setTimeout(() => child.kill("SIGKILL"), 15_000);

  await exited;
  clearTimeout(timer);
}

/** The synthetic screen the headless browser can "share" — a canvas
 * that keeps painting (captureStream only captures on paint). */
function injectSyntheticCapture(page: Page): void {
  void page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getDisplayMedia: () => {
          const canvas = document.createElement("canvas");
          canvas.width = 640;
          canvas.height = 360;
          (window as unknown as Record<string, unknown>).__keep = canvas;

          const ctx = canvas.getContext("2d");

          if (ctx) {
            ctx.fillStyle = "#3366aa";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            setInterval(() => {
              ctx.fillStyle = Math.random() < 0.5 ? "#3366aa" : "#aa6633";
              ctx.fillRect(0, 0, canvas.width, canvas.height);
            }, 100);
          }

          return Promise.resolve(canvas.captureStream(10));
        },
      },
    });
  });
}

test("a room, its people, and the stream ride out a server restart", async ({
  browser,
}) => {
  test.setTimeout(90_000);

  // One database directory for BOTH boots — the second process must
  // adopt what the first persisted, which is the entire point.
  const dbDir = await mkdtemp(join(tmpdir(), "amphi-restart-"));
  let server: ChildProcess | null = null;
  const contexts: BrowserContext[] = [];

  try {
    server = await bootServer(dbDir);

    // This instance's own administrator (fresh DB, so the setup
    // screen). Explicit EMPTY storageState: the project's admin.json
    // applies to manual newContext() calls too (room.test.ts
    // documents the quirk), and its 4318 cookie has no business on
    // this instance.
    const sharerCtx = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    contexts.push(sharerCtx);
    const sharer = await sharerCtx.newPage();

    // Before ANY navigation: init scripts ride page LOADS, and the
    // flow past login is SPA routing — no reload ever happens again.
    injectSyntheticCapture(sharer);

    await sharer.goto(`${ORIGIN}/login`);
    await sharer.getByLabel("Username").fill("restart_admin");
    await sharer.getByLabel("Password").fill("restart_admin_password");
    await sharer
      .getByRole("button", { name: "Create administrator account" })
      .click();
    await sharer.waitForURL(`${ORIGIN}/`);

    await sharer.getByRole("button", { name: "Create a room" }).click();
    await sharer.waitForURL(/\/r\/[0-9a-f]{16}$/);

    const roomUrl = sharer.url();

    // The header opens the dialog; its confirm shares the header's
    // name, so it is scoped to the dialog (two buttons otherwise).
    await sharer.getByRole("button", { name: "Start sharing" }).click();
    await sharer
      .getByRole("dialog", { name: "Start sharing" })
      .getByRole("button", { name: "Start sharing" })
      .click();
    // A stream live: the header still offers the start (D2), and the
    // Stop is on the sharer's own tile (v7 — the header never ends a stream).
    await expect(
      sharer.getByRole("button", { name: "Start sharing" }),
    ).toBeVisible();
    await expect(
      sharer.getByRole("button", { name: "Stop sharing" }),
    ).toBeVisible();

    const viewerCtx = await browser.newContext({
      storageState: { cookies: [], origins: [] },
    });
    contexts.push(viewerCtx);
    const viewer = await viewerCtx.newPage();

    await viewer.goto(roomUrl);

    const tile = viewer
      .getByRole("list", { name: "Live streams" })
      .locator("video");

    await expect(tile).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () =>
        tile.evaluate((video) => (video as HTMLVideoElement).readyState),
      )
      .toBeGreaterThanOrEqual(1);

    // The deploy: graceful stop, the sweep's server-restarting
    // goodbye, a window of nothing, then a fresh process over the
    // same database.
    await stopServer(server);

    const banner = (page: Page) =>
      page.getByRole("status").filter({ hasText: "Lost the connection" });

    // Both sides know at once — the banner is the outage's face, and
    // the countdown runs against the client's 60 s give-up.
    await expect(banner(sharer)).toBeVisible({ timeout: 10_000 });
    await expect(banner(viewer)).toBeVisible({ timeout: 10_000 });

    server = await bootServer(dbDir);

    // The recovery: banners clear, both people are back in the SAME
    // room link (ROOM1's persistence; a fresh join on a live
    // identity), and the stream returns — the sharer's still-live
    // capture was re-published under the new server identity (ROOM6).
    await expect(banner(sharer)).toBeHidden({ timeout: 20_000 });
    await expect(banner(viewer)).toBeHidden({ timeout: 20_000 });

    await expect(
      sharer.getByRole("button", { name: "In the room" }),
    ).toContainText("2", { timeout: 20_000 });
    await expect(
      viewer.getByRole("button", { name: "In the room" }),
    ).toContainText("2");

    // The sharer never stopped sharing — the capture rode out the
    // restart locally, and the re-publish (ROOM6) is what brings the
    // producers back server-side: the own tile (with its Stop) and
    // the header's Start sharing is back on both.
    await expect(
      sharer.getByRole("button", { name: "Start sharing" }),
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      sharer.getByRole("button", { name: "Stop sharing" }),
    ).toBeVisible();

    await expect(tile).toBeVisible({ timeout: 20_000 });
    await expect
      .poll(async () =>
        tile.evaluate((video) => (video as HTMLVideoElement).readyState),
      )
      .toBeGreaterThanOrEqual(1);
  } finally {
    // Nothing this test started outlives it — a leaked server on the
    // port poisons every later run (found the hard way).
    if (server) await stopServer(server);

    for (const context of contexts) await context.close();
  }
});
