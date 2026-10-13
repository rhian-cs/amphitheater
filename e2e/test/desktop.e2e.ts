import { mkdir } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { createRequire } from "node:module";
import {
  expect,
  test,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import { _electron as electron } from "playwright";
import { PORT } from "../webServer";

/**
 * The desktop shell's first-run story (5b): no instance until the user
 * names one, then the choice sticks across restarts. Runs against the
 * throwaway e2e instance — http, which also proves the shell CSP allows
 * plain-http user-chosen instances (Jellyfin model).
 */

const require = createRequire(import.meta.url);

const DESKTOP_DIR = path.resolve(import.meta.dirname, "..", "..", "desktop");

/** Throwaway userData: isolates the single-instance lock AND the
 * app://shell localStorage (where the instance choice lives).
 * testInfo.outputPath is Playwright's per-test output dir — unique
 * per run, so nothing is ever deleted to reset state. */
function userDataDir(testInfo: { outputPath: (name: string) => string }) {
  return testInfo.outputPath("user-data");
}

const INSTANCE = `http://127.0.0.1:${PORT}`;

/** A loopback port with nothing on it — the "dev server never
 *  started" state. Probed then released; the race back is nil on
 *  loopback, and the shell's watch retries every 2 s regardless. */
function reserveFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();

    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as net.AddressInfo;

      probe.close(() => resolve(port));
    });
  });
}

async function launchShell(
  userData: string,
  extraEnv: Record<string, string> = {},
): Promise<ElectronApplication> {
  // require("electron") in a node context returns the binary path —
  // deterministic under pnpm's strict node_modules, where playwright's
  // own resolution wouldn't find desktop's electron.
  const executablePath = require("electron") as unknown as string;

  return electron.launch({
    executablePath,
    args: [DESKTOP_DIR],
    env: {
      ...process.env,
      AMPHI_DESKTOP_USER_DATA: userData,
      ...extraEnv,
    },
  });
}

async function firstWindow(app: ElectronApplication): Promise<Page> {
  const page = await app.firstWindow();

  // A load that isn't logged didn't happen; a hung one neither.
  expect(await app.evaluate(({ app: a }) => a.getVersion())).toBeTruthy();

  return page;
}

test("first run: pick the instance, land on the lobby, remember it", async ({}, testInfo) => {
  const USER_DATA = userDataDir(testInfo);

  await mkdir(USER_DATA, { recursive: true });

  // --- First launch: the picker is the whole app.
  const app = await launchShell(USER_DATA);
  const page = await firstWindow(app);

  await expect(
    page.getByText("Connect to your Amphitheater instance"),
  ).toBeVisible();

  // --- Garbage is refused without a network call.
  await page.getByLabel("Add an instance").fill("not-a-url");
  await page.getByRole("button", { name: "Add" }).click();
  await expect(page.getByRole("alert")).toContainText("doesn't look like");

  // --- The throwaway instance answers and is committed (reload).
  await page.getByLabel("Add an instance").fill(INSTANCE);
  await page.getByRole("button", { name: "Add" }).click();

  // Fresh DB, no session: the lobby's join-only hint is the landing
  // proof — the shell just talked to the instance cross-origin.
  await expect(page.getByText("Log in to create a room")).toBeVisible({
    timeout: 15_000,
  });

  // Settings carries the saved list (the instance paragraph is gone,
  // D3) — the row names the instance and marks it current.
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByText(INSTANCE)).toBeVisible();
  await expect(page.getByText("current")).toBeVisible();
  await expect(
    page.getByRole("button", { name: `Remove ${INSTANCE}` }),
  ).toBeVisible();

  await app.close();

  // --- Second launch, same userData: the choice survived the restart.
  const again = await launchShell(USER_DATA);
  const relaunched = await firstWindow(again);

  await expect(
    relaunched.getByText("Log in to create a room"),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    relaunched.getByText("Connect to your Amphitheater instance"),
  ).toHaveCount(0);

  await again.close();
});

test("navigation is locked to the shell origin", async ({}, testInfo) => {
  const USER_DATA = userDataDir(testInfo);

  await mkdir(USER_DATA, { recursive: true });

  const app = await launchShell(USER_DATA);
  const page = await firstWindow(app);

  // window.open is refused outright: no second window ever exists.
  // (A denied open returns null; an allowed one returns a Window —
  // which cannot cross evaluate()'s boundary, so anything but null
  // fails this assertion.)
  const openedNothing = await page.evaluate(
    (target) => window.open(target) === null,
    `${INSTANCE}/`,
  );
  expect(openedNothing).toBe(true);
  expect(app.windows()).toHaveLength(1);

  // The full attack shape under test: a renderer-initiated load of
  // reachable non-shell content (the throwaway instance serves a
  // real SPA). The guard must cancel it in place — the window keeps
  // the app://shell document, where the CSP + preload actually apply.
  // (Assertion reads location from the page itself: toHaveURL is
  // unusable after a canceled navigation, which leaves Playwright's
  // frame bookkeeping mid-load forever.)
  await page.evaluate((target) => {
    location.href = target;
  }, `${INSTANCE}/`);

  await expect
    .poll(async () => page.evaluate(() => location.href))
    .toContain("app://shell/");

  await app.close();
});

test("dev mode: dead dev server shows a fallback, then auto-loads when it comes up", async ({}, testInfo) => {
  const USER_DATA = userDataDir(testInfo);

  await mkdir(USER_DATA, { recursive: true });

  const DEV_PORT = await reserveFreePort();

  // Shell pointed at a dev server that doesn't exist — the
  // "dev:desktop without dev:client" mistake.
  const app = await launchShell(USER_DATA, {
    AMPHI_DESKTOP_DEV_URL: `http://127.0.0.1:${DEV_PORT}`,
  });
  const page = await firstWindow(app);

  // Not a blank frame: the fallback names the problem.
  await expect(page.getByText("Dev server not running")).toBeVisible();

  // The dev server "starts" mid-flight — a minimal page, not the
  // real client: this case proves the shell's retry, not the client.
  const devServer = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end('<!doctype html><meta charset="utf-8"><p>dev server up</p>');
  });

  await new Promise<void>((resolve) => devServer.listen(DEV_PORT, resolve));

  await expect(page.getByText("dev server up")).toBeVisible({
    timeout: 10_000,
  });

  devServer.close();
  await app.close();
});
