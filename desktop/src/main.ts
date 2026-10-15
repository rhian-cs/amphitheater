import {
  app,
  BrowserWindow,
  desktopCapturer,
  dialog,
  ipcMain,
  Menu,
  net,
  protocol,
  safeStorage,
  session,
} from "electron";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveAppFile } from "./appProtocol.js";
import { resolveClientRoot } from "./clientRoot.js";
import { resolveIconPath } from "./iconPath.js";
import { installNavigationGuard } from "./navigationGuard.js";
import { installAudioBridge } from "./audioBridge.js";
import { installTokenStore } from "./tokenStore.js";
import { createNodeBinaryLookup } from "./pwNodeProps.js";
import {
  createAppAudio,
  tagOwnStreams,
  type AppAudio,
} from "./relay/appAudio.js";
import {
  applyCaptureSwitches,
  installDisplayCapture,
} from "./relay/displayCapture.js";
import { DESKTOP_CSP, DESKTOP_DEV_CSP } from "./csp.js";
import { devFallbackUrl, watchDevServer } from "./devFallback.js";

/** The shell's internal origin for the client bundle. */
const SCHEME = "app";
const HOST = "shell";
const START_URL = `${SCHEME}://${HOST}/`;

/**
 * Dev mode: point the shell at the Vite dev server instead of the
 * built bundle (`pnpm --filter @amphi/client dev` must be running).
 * The Vite proxy keeps API + ws same-origin in dev, exactly like a
 * browser. Normalized to a trailing slash so the webRequest URL
 * pattern below is valid either way.
 */
const DEV_URL = process.env.AMPHI_DESKTOP_DEV_URL?.replace(/\/?$/, "/");

/** Chromium's code for a load superseded by another — never a
 *  verdict on the server, so the dev fallback ignores it. */
const ERR_ABORTED = -3;

const CLIENT_ROOT = resolveClientRoot({
  isPackaged: app.isPackaged,
  resourcesPath: process.resourcesPath,
});

// dist/../THIRD_PARTY_NOTICES.txt — the layout is identical in dev
// (desktop/) and packaged (asar root), so one path serves both.
const NOTICES_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "THIRD_PARTY_NOTICES.txt",
);

// Content types the client ships, set explicitly so the protocol
// never depends on net.fetch's internal file sniffing.
const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
};

const log = (message: string) => console.log(`[desktop] ${message}`);

function serveClient() {
  protocol.handle(SCHEME, (request) => {
    const resolved = resolveAppFile(CLIENT_ROOT, new URL(request.url).pathname);

    if (!resolved) {
      return new Response("not found", { status: 404 });
    }

    const contentType =
      CONTENT_TYPES[extname(resolved.path).toLowerCase()] ??
      "application/octet-stream";

    return net.fetch(pathToFileURL(resolved.path).toString()).then(
      (file) =>
        new Response(file.body, {
          status: file.status,
          headers: {
            "Content-Type": contentType,
            // Every response carries the strict policy; documents are
            // what it's really for.
            "Content-Security-Policy": DESKTOP_CSP,
          },
        }),
    );
  });
}

let mainWindow: BrowserWindow | null = null;

// Dev fallback lifecycle (devFallback.ts): one watch at a time — a
// failure of a retried DEV_URL load replaces the previous watcher.
let stopDevWatch: (() => void) | null = null;

/** Dev mode only: swap the blank failed frame for the fallback page
 *  and watch for the dev server to come up. */
function showDevFallback(win: BrowserWindow) {
  if (!DEV_URL) return;

  log(`dev server unreachable — fallback shown, watching ${DEV_URL}`);
  void win.loadURL(devFallbackUrl(DEV_URL));

  stopDevWatch?.();
  stopDevWatch = watchDevServer(DEV_URL, {
    fetchImpl: (target) => net.fetch(target),
    onUp: () => {
      log(`dev server up — loading ${DEV_URL}`);
      void win.loadURL(DEV_URL);
    },
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 720,
    minHeight: 480,
    autoHideMenuBar: true,
    // Linux does not inherit a window icon from the package — without
    // this the taskbar/alt-tab shows Electron's default (the .desktop
    // entry only covers app-grid launchers).
    icon: resolveIconPath({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
    }),
    backgroundColor: "#0a0a0a", // the client's neutral-950 backdrop
    title: "Amphitheater",
    webPreferences: {
      // Sandbox + isolation stay on; the ONLY bridge is the preload.
      preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)),
    },
  });

  // An event that isn't logged didn't happen — page loads included.
  win.webContents.on("did-finish-load", () => {
    const url = win.webContents.getURL();
    log(`client loaded (${url.startsWith("data:") ? "dev fallback" : url})`);
  });
  win.webContents.on(
    "did-fail-load",
    (_event, code, description, url, isMainFrame) => {
      log(`client load FAILED: ${url} (${code} ${description})`);

      // Main frame only: a failed DEV_URL load means the Vite dev
      // server isn't running — show the fallback and watch for it
      // (devFallback.ts). Subresource failures and ERR_ABORTED say
      // nothing about the server, so they only log.
      if (!isMainFrame || code === ERR_ABORTED || url !== DEV_URL) return;

      showDevFallback(win);
    },
  );
  win.webContents.on("render-process-gone", (_event, details) => {
    log(`renderer gone: ${details.reason}`);
  });

  // The privileged window shows only the bundled client — nothing
  // may navigate it anywhere else (see navigationGuard.ts).
  installNavigationGuard(win.webContents, {
    allowedPrefixes: DEV_URL ? [START_URL, DEV_URL] : [START_URL],
    log,
  });

  if (DEV_URL) {
    log(`dev mode: loading ${DEV_URL}`);
    // Vite's HMR injects inline scripts and its ws is same-origin —
    // dev gets a documented relaxation, production stays strict.
    session.defaultSession.webRequest.onHeadersReceived(
      { urls: [`${DEV_URL}*`] },
      (details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            "Content-Security-Policy": [DESKTOP_DEV_CSP],
          },
        });
      },
    );
    void win.loadURL(DEV_URL);
  } else {
    void win.loadURL(START_URL);
  }

  win.on("closed", () => {
    mainWindow = null;

    stopDevWatch?.();
    stopDevWatch = null;
  });
  mainWindow = win;
}

// Single instance: a second launch focuses the first instead.
// A distinct userData dir (e2e isolation, future portable installs).
// Must precede the single-instance lock — the lock keys off this path.
const userDataDir = process.env.AMPHI_DESKTOP_USER_DATA;

if (userDataDir) app.setPath("userData", resolve(userDataDir));

// Audio stream tagging must land before anything spawns: every
// stream Electron creates then carries our pid, so "all audio"
// can skip our own playback (no echo of the share we're watching).
tagOwnStreams();

// Capture switches must land before app ready: they decide how the
// window itself is created (native Wayland client vs X11).
applyCaptureSwitches(app);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const [win] = BrowserWindow.getAllWindows();
    win?.restore();
    win?.focus();
  });

  // Standard+secure: a stable origin (app://shell) rather than
  // file://'s "null" — 5b's instance CORS depends on it.
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true },
    },
  ]);

  // The bridge's identity half, answered synchronously at preload
  // init. 5b/5c add invoke channels on this same name space.
  ipcMain.on("amphi:app-info", (event) => {
    event.returnValue = {
      platform: process.platform,
      appVersion: app.getVersion(),
    };
  });

  // §4.11: the shell's generated notices (desktop's npm tree — the
  // scanner-invisible parts are the About card's curated credits).
  // Same relative layout dev (desktop/) and packaged (asar root):
  // dist/../THIRD_PARTY_NOTICES.txt. Empty when never generated —
  // the card says "not available" rather than pretending.
  ipcMain.handle("amphi:get-notices", async () => {
    try {
      return await readFile(NOTICES_PATH, "utf8");
    } catch {
      log("license notices absent (generate with pnpm run licenses)");
      return "";
    }
  });

  app.whenReady().then(() => {
    if (!DEV_URL && !existsSync(join(CLIENT_ROOT, "index.html"))) {
      dialog.showErrorBox(
        "Amphitheater: client bundle missing",
        `No client build at ${CLIENT_ROOT}.\nRun: pnpm --filter @amphi/client build`,
      );
      app.quit();
      return;
    }

    // Instance bearer tokens (audit L1): safeStorage-sealed under
    // userData before the client can ask for one. Needs no window.
    installTokenStore({
      ipcMain,
      safeStorage,
      filePath: join(app.getPath("userData"), "auth-tokens.json"),
      log,
    });

    serveClient();
    // Portal capture: without a main-process handler, getDisplayMedia
    // in the shell never resolves (5c).
    installDisplayCapture({
      session: session.defaultSession,
      desktopCapturer,
      Menu,
    });

    // Per-app audio (5c): one session for the shell's lifetime —
    // the picker needs live app groups before any share starts.
    // A missing addon degrades to an empty session, never a crash.
    // Sandbox-aware naming: comm first, then the node's own
    // application.process.binary (Flatpak Discord et al).
    const appAudio: AppAudio = createAppAudio({
      nodeBinaries: createNodeBinaryLookup(),
    });
    appAudio.start();
    installAudioBridge({
      appAudio,
      ipcMain,
      getWindow: () => mainWindow,
    });

    createWindow();
    log(
      `shell up (electron ${process.versions.electron}, platform ${process.platform})`,
    );
  });

  app.on("window-all-closed", () => app.quit());
}
