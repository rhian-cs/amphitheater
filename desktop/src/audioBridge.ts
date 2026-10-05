/**
 * IPC bridge between the per-app audio wrapper (relay/appAudio.ts)
 * and the renderer: channels on the amphi: namespace the preload
 * owns. This module is ours (not relay-derived) — thin forwarding
 * plus the two policies that belong here, not in the wrapper:
 *
 * - Frames only flow while a share is tapping (amphi:audio-start
 *   set the flag; audio-stop clears it) — no idle PCM over IPC.
 * - Pushes die silently when no window exists (boot race, window
 *   closed) — an unlogged event here is fine, the wrapper logs the
 *   state changes themselves.
 *
 * Structural ipc/webContents types so tests fake Electron without
 * loading it, same as the relay modules.
 */

import type { DesktopAudioSelection } from "@amphi/shared/desktop";
import type { AppAudio } from "./relay/appAudio.js";

export interface IpcMainLike {
  handle(channel: string, listener: (event: unknown) => unknown): void;
  on(
    channel: string,
    listener: (event: unknown, ...args: unknown[]) => void,
  ): void;
}

export interface WebContentsLike {
  send(channel: string, ...args: unknown[]): void;
}

/** Everything the bridge needs; main.ts supplies real Electron. */
export interface AudioBridgeDeps {
  appAudio: AppAudio;
  ipcMain: IpcMainLike;
  /** The live window, or null when none exists yet/anymore. */
  getWindow: () => {
    isDestroyed(): boolean;
    webContents: WebContentsLike;
  } | null;
  log?: (message: string) => void;
}

export function installAudioBridge(deps: AudioBridgeDeps): void {
  const { appAudio, ipcMain, getWindow } = deps;
  const log = deps.log ?? ((m: string) => console.log(`[desktop] ${m}`));
  let sharing = false;

  const push = (channel: string, payload: unknown): void => {
    const win = getWindow();
    if (!win || win.isDestroyed()) return;
    win.webContents.send(channel, payload);
  };

  ipcMain.handle("amphi:get-audio-apps", () => appAudio.getGroups());

  // A real re-read of the audio world (the addon re-enumerates on
  // connect); returns the fresh list so the click feels synchronous.
  ipcMain.handle("amphi:refresh-audio-apps", () => {
    appAudio.refresh();
    return appAudio.getGroups();
  });

  ipcMain.on("amphi:audio-start", (_event, selection) => {
    sharing = true;
    // From the bridge we accept any shape; the wrapper is the
    // semantics keeper (missing fields land on "none").
    appAudio.setSelection(
      (selection ?? { mode: "none" }) as DesktopAudioSelection,
    );
    log(`audio share start: ${JSON.stringify(selection ?? { mode: "none" })}`);
  });

  ipcMain.on("amphi:audio-stop", () => {
    sharing = false;
    appAudio.setSelection({ mode: "none" });
    log("audio share stop");
  });

  // The picker stays live while mounted: every group change pushes.
  appAudio.onGroups((groups) => push("amphi:audio-apps", groups));

  appAudio.onData((frame) => {
    if (sharing) push("amphi:audio-frame", frame);
  });
}
