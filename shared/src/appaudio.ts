/**
 * The per-app audio contract: what a provider of tapped application
 * audio exposes to the client. The Amphitheater Audio Layer (loopback
 * tray daemon, browsers) implements this shape; audio-side client
 * code consumes it — never a concrete provider.
 *
 * Lives in shared (not client) because both ends compile against it.
 * Task 12 split the per-app audio surface into this provider-agnostic
 * `AppAudioBridge` when the layer learned to implement the same
 * contract the Electron shell once did; the shell-only
 * identity/vault/notices surface died with the shell (DR7).
 */

/** One capturable application (5c): a process with its audio streams. */
export interface DesktopAudioApp {
  /** Owning process id, 0 when PipeWire could not tell. */
  pid: number;
  /** Real app name, resolved from /proc/<pid>/comm by the provider. */
  name: string;
  /** The app's audio source ids (a selection maps these to taps). */
  sourceIds: string[];
}

/** What a share wants tapped (mirrors the layer-side wrapper). */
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

/**
 * One open tap (v7): a stream's claim on some apps' audio, its own
 * frame sink, and its own end. Several taps may be open at once —
 * one per live stream — and the bridge keeps the daemon selecting
 * their UNION; each frame routes by sourceId to every tap that
 * claims it and to nobody else. Closing the last tap untaps
 * everything (the privacy invariant); session end untaps regardless.
 */
export interface AudioTap {
  /** This tap's frame sink; null detaches — frames stop for THIS
   *  tap only. */
  setHandler(cb: ((frame: DesktopAudioFrame) => void) | null): void;
  /** Ends the tap: detaches and releases its claim. Idempotent;
   *  other taps are untouched. */
  close(): void;
}

/**
 * The per-app audio surface (5c), provider-agnostic (Task 12): the
 * Amphitheater Audio Layer (browser tray daemon) implements it over
 * loopback WebSocket. Audio-side client code takes this type — never
 * a concrete provider. Since v7 the tapping surface is per TAP: a
 * sharer may run several streams, each tapping its own apps, over
 * the one connection (the daemon's single-client slot).
 */
export interface AppAudioBridge {
  /** Current per-app audio sources (empty when none found). */
  getAudioApps(): Promise<DesktopAudioApp[]>;
  /** Re-reads the audio world (reconnect + re-enumerate); snapshot
   *  back, pushes follow. The picker's Refresh button. */
  refreshAudioApps(): Promise<DesktopAudioApp[]>;
  /** Live app list while the picker is open; returns an unsubscriber. */
  onAudioApps(cb: (apps: DesktopAudioApp[]) => void): () => void;
  /** Begin tapping per the selection (validates nothing — 5c): one
   *  tap with its own sink and its own close. */
  openAudioTap(selection: DesktopAudioSelection): AudioTap;
}
