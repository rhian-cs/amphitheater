/**
 * The desktop half of the bridge: exposes exactly `DesktopBridge`
 * (@amphi/shared/desktop) on window.amphiDesktop. Nothing else —
 * the client never learns Electron exists beyond this shape.
 *
 * .cts on purpose: sandboxed preloads load as CommonJS, and the
 * sandbox stays on (it's the more isolated preload mode).
 */
const { contextBridge, ipcRenderer } = require("electron");
import type { DesktopBridge } from "@amphi/shared/desktop";

// Identity comes from the main process so the preload never guesses.
const info = ipcRenderer.sendSync("amphi:app-info") as {
  platform: string;
  appVersion: string;
};

contextBridge.exposeInMainWorld("amphiDesktop", {
  isDesktop: true,
  platform: info.platform,
  appVersion: info.appVersion,
} satisfies DesktopBridge);
