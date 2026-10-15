/**
 * The desktop half of the bridge: exposes exactly `DesktopBridge`
 * (@amphi/shared/desktop) on window.amphiDesktop. Nothing else —
 * the client never learns Electron exists beyond this shape.
 *
 * .cts on purpose: sandboxed preloads load as CommonJS, and the
 * sandbox stays on (it's the more isolated preload mode).
 */
const { contextBridge, ipcRenderer } = require("electron");
import type {
  DesktopAudioApp,
  DesktopAudioFrame,
  DesktopAudioSelection,
  DesktopBridge,
} from "@amphi/shared/desktop";

// Identity comes from the main process so the preload never guesses.
const info = ipcRenderer.sendSync("amphi:app-info") as {
  platform: string;
  appVersion: string;
};

// The one frame sink (5c). Frames arrive from the main process only
// while a share is tapping; null detaches and stops the flow.
let audioFrameHandler: ((frame: DesktopAudioFrame) => void) | null = null;
ipcRenderer.on("amphi:audio-frame", (_e: unknown, frame: DesktopAudioFrame) => {
  audioFrameHandler?.(frame);
});

contextBridge.exposeInMainWorld("amphiDesktop", {
  isDesktop: true,
  platform: info.platform,
  appVersion: info.appVersion,

  getDesktopNotices: () => ipcRenderer.invoke("amphi:get-notices"),

  // Instance bearer tokens (L1): the vault lives in the main
  // process (safeStorage-sealed at rest) — the renderer only ever
  // sees plaintext in memory, never on disk.
  getAuthToken: (origin: string) =>
    ipcRenderer.invoke("amphi:get-auth-token", origin),
  storeAuthToken: (origin: string, token: string) =>
    ipcRenderer.invoke("amphi:store-auth-token", origin, token),
  clearAuthToken: (origin: string) =>
    ipcRenderer.invoke("amphi:clear-auth-token", origin),

  getAudioApps: () => ipcRenderer.invoke("amphi:get-audio-apps"),
  refreshAudioApps: () => ipcRenderer.invoke("amphi:refresh-audio-apps"),
  onAudioApps: (cb: (apps: DesktopAudioApp[]) => void) => {
    const listener = (_e: unknown, apps: DesktopAudioApp[]) => cb(apps);
    ipcRenderer.on("amphi:audio-apps", listener as never);
    return () => {
      ipcRenderer.removeListener("amphi:audio-apps", listener as never);
    };
  },
  startShareAudio: (selection: DesktopAudioSelection) =>
    ipcRenderer.send("amphi:audio-start", selection),
  stopShareAudio: () => ipcRenderer.send("amphi:audio-stop"),
  setAudioDataHandler: (cb: ((frame: DesktopAudioFrame) => void) | null) => {
    audioFrameHandler = cb;
  },
} satisfies DesktopBridge);
