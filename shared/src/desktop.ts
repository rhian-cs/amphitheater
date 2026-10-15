/**
 * The desktop bridge contract (Task 5): what the Electron preload
 * exposes on `window.amphiDesktop`. This is the narrow, documented
 * interface between the shell and the client — the client never
 * touches Electron APIs directly, only this shape.
 *
 * Lives in shared (not client or desktop) because both sides compile
 * against it: the preload builds the object, the client consumes it.
 */

/** One capturable application (5c): a process with its audio streams. */
export interface DesktopAudioApp {
  /** Owning process id, 0 when PipeWire could not tell. */
  pid: number;
  /** Real app name, resolved from /proc/<pid>/comm by the shell. */
  name: string;
  /** The app's audio source ids (a selection maps these to taps). */
  sourceIds: string[];
}

/** What a share wants tapped (mirrors the shell-side wrapper). */
export interface DesktopAudioSelection {
  mode: "none" | "all" | "ids";
  /** Source ids for "ids" mode. */
  ids?: string[];
}

/** One chunk of interleaved Float32 PCM from a tapped app. */
export interface DesktopAudioFrame {
  sourceId: string;
  samples: Float32Array;
  channels: number;
  sampleRate: number;
}

/** Capabilities the shell currently reports. Grows with 5b/5c. */
export interface DesktopBridge {
  /** Present only in the desktop shell — the detection flag. */
  readonly isDesktop: true;
  /** The shell's `process.platform` ("linux", "win32", "darwin"). */
  readonly platform: string;
  /** The shell package version. */
  readonly appVersion: string;
  /** Instance bearer tokens (audit L1): kept in the shell's
   *  safeStorage vault — encrypted at rest under userData, never
   *  localStorage (plaintext in the profile dir). Empty = none
   *  stored for that origin. */
  getAuthToken(origin: string): Promise<string>;
  /** Store ("" clears). Resolves once the vault is updated. */
  storeAuthToken(origin: string, token: string): Promise<void>;
  /** Forget the origin's token. */
  clearAuthToken(origin: string): Promise<void>;
  /** The shell's THIRD_PARTY_NOTICES.txt (generated at build; empty
   *  string when absent — the About card explains). */
  getDesktopNotices(): Promise<string>;
  /** Current per-app audio sources (empty off Linux / no addon). */
  getAudioApps(): Promise<DesktopAudioApp[]>;
  /** Re-reads the audio world (reconnect + re-enumerate); snapshot
   *  back, pushes follow. The picker's Refresh button. */
  refreshAudioApps(): Promise<DesktopAudioApp[]>;
  /** Live app list while the picker is open; returns an unsubscriber. */
  onAudioApps(cb: (apps: DesktopAudioApp[]) => void): () => void;
  /** Begin tapping per the selection (validates nothing — 5c). */
  startShareAudio(selection: DesktopAudioSelection): void;
  /** Stop tapping and drop the frame handler. */
  stopShareAudio(): void;
  /** The one frame sink; null detaches. Audio frames stop without it. */
  setAudioDataHandler(
    cb: ((frame: DesktopAudioFrame) => void) | null,
  ): void;
}

declare global {
  interface Window {
    /**
     * Set by the desktop shell's preload; undefined in every plain
     * browser. Check with `isDesktopClient()` (client/src/desktop.ts)
     * rather than poking this by hand.
     */
    readonly amphiDesktop?: DesktopBridge;
  }
}
