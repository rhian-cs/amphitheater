/**
 * Per-app audio for the desktop shell — thin wrapper around the
 * vendored @relay/audio native addon (desktop/vendor/relay-audio;
 * PipeWire on Linux). Derived from the upstream Relay client's
 * audio wrapper; see ATTRIBUTION.md in this directory.
 *
 * Narrow interface (core code touches nothing else here):
 *   tagOwnStreams()        — once, before app ready
 *   createAppAudio(deps?)  — one capture session (DI for tests)
 *
 * Naming/grouping (ours, not upstream's): stream names are app
 * self-reports (a "WebRTC…" stream was named by Chromium, not the
 * app), so groups resolve real names from /proc/<pid>/comm and key
 * on the process — the picker and exclusions work per-app.
 *
 * No microphone path exists here: the addon only ever taps
 * playback (application) streams. Mic never.
 */

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

/** Subset of the addon's AudioSource the wrapper relies on. */
export interface AudioSourceLike {
  /** PipeWire node global id, as a string. */
  id: string;
  /** App self-reported name (may be Chromium's, not the app's). */
  name: string;
  /** Owning process id, 0 when PipeWire could not tell. */
  pid: number;
  kind: string;
}

/** One chunk of interleaved Float32 PCM from a tapped source. */
export interface AudioFrameLike {
  sourceId: string;
  samples: Float32Array;
  channels: number;
  sampleRate: number;
}

/** Structural stand-in so tests fake the addon without loading it. */
export interface AudioCaptureLike {
  start(): boolean;
  stop(): void;
  listSources(): AudioSourceLike[];
  /** Tap exactly these source ids. Pass [] to un-tap everything. */
  setSelected(ids: string[]): void;
  on(
    event: "data",
    cb: (frame: AudioFrameLike) => void,
  ): () => void;
  on(
    event: "sources",
    cb: (sources: AudioSourceLike[]) => void,
  ): () => void;
  on(event: "error", cb: (err: Error) => void): () => void;
}

export type AudioCaptureCtor = new () => AudioCaptureLike;

/** What a share session wants tapped. */
export interface AppAudioSelection {
  mode: "none" | "all" | "ids";
  /** Source ids for "ids" mode (a picker app's whole group). */
  ids?: string[];
  /**
   * Group names never tapped by "all" mode. Matched against
   * comm-resolved names, not self-reported ones.
   */
  exclusions?: string[];
}

/** One app: its process, resolved name, and every stream it owns. */
export interface AppAudioGroup {
  pid: number;
  name: string;
  sourceIds: string[];
}

export interface AppAudioDeps {
  /**
   * Loads the addon. Lazily — a missing prebuilt must degrade to
   * "no app audio", never kill the shell at startup.
   */
  loadCapture?: () => AudioCaptureCtor;
  /** Reads /proc/<pid>/comm; injectable so tests never touch /proc. */
  readComm?: (pid: number) => string | undefined;
  /**
   * Resolves application.process.binary per source id (pw-dump) —
   * the name source for sandboxed apps whose pid is 0 or a
   * namespace pid (Flatpak Discord: no /proc entry on the host).
   * Injectable; absent = skip (names fall back to self-reports).
   */
  nodeBinaries?: (
    sourceIds: readonly string[],
  ) => Promise<Map<string, string>>;
  /** The shell's own pid (skipped by "all" mode). */
  ownPid?: number;
  log?: (message: string) => void;
}

export interface AppAudio {
  /** Connect to PipeWire and begin emitting source groups. */
  start(): void;
  stop(): void;
  /**
   * Full re-enumeration: reconnect and re-emit. The addon pushes
   * "sources" on change, but if its one-shot enumeration raced a
   * stream into existence (paused app at boot), only a reconnect
   * re-reads the world. Manual + on-room-entry, never a poll.
   */
  refresh(): void;
  /** Current raw sources (application kind only). */
  getSources(): AudioSourceLike[];
  /** Sources folded by process, names resolved from /proc. */
  getGroups(): AppAudioGroup[];
  /** Fires immediately and on every change; returns an unsubscriber. */
  onGroups(cb: (groups: AppAudioGroup[]) => void): () => void;
  setSelection(selection: AppAudioSelection): void;
  /** Tapped PCM frames; returns an unsubscriber. */
  onData(cb: (frame: AudioFrameLike) => void): () => void;
}

/**
 * Tag every audio stream Electron creates with our PID (Linux
 * only), so "all" mode can recognize and skip our own playback —
 * without this, watching a share echoes it back into the room
 * (upstream's lesson). Must run before app ready.
 */
export function tagOwnStreams(): void {
  if (process.platform !== "linux") return;
  const ownPidProp = `application.process.id=${process.pid}`;
  process.env.PULSE_PROP = process.env.PULSE_PROP
    ? `${process.env.PULSE_PROP} ${ownPidProp}`
    : ownPidProp;
}

// createRequire, not a static import: the addon (and its .node
// binary) loads only when a session is actually created.
const defaultLoadCapture = (): AudioCaptureCtor => {
  const require = createRequire(import.meta.url);
  const mod = require("@relay/audio") as {
    AudioCapture: AudioCaptureCtor;
  };
  return mod.AudioCapture;
};

const defaultReadComm = (pid: number): string | undefined => {
  if (process.platform !== "linux") return undefined;
  try {
    return readFileSync(`/proc/${pid}/comm`, "utf8").trim() || undefined;
  } catch {
    return undefined; // process died between listing and reading
  }
};

export function createAppAudio(deps: AppAudioDeps = {}): AppAudio {
  const loadCapture = deps.loadCapture ?? defaultLoadCapture;
  const readComm = deps.readComm ?? defaultReadComm;
  const nodeBinaries = deps.nodeBinaries;
  const ownPid = deps.ownPid ?? process.pid;
  const log =
    deps.log ?? ((message: string) => console.log(`[desktop] ${message}`));

  // A failed load is a missing feature, not a dead shell: the
  // session exists, is started/stopped, and simply stays empty.
  let cap: AudioCaptureLike | null = null;
  try {
    cap = new (loadCapture())();
  } catch (err) {
    log(
      `app audio unavailable: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }

  let sources: AudioSourceLike[] = [];
  let selection: AppAudioSelection = { mode: "none" };
  /** Last-known application.process.binary per source id. */
  let binaryBySource = new Map<string, string>();
  const groupListeners = new Set<(groups: AppAudioGroup[]) => void>();
  const dataListeners = new Set<(frame: AudioFrameLike) => void>();

  /**
   * Folds sources into per-app groups. Name precedence: /proc comm
   * (real binary, host pid) → application.process.binary (real
   * binary, sandboxed pid/none) → the app's self-report (may be
   * Chromium's stream naming, not the app's). Group key follows the
   * resolution: host pid when comm worked, else the resolved name —
   * sandboxed apps can share a meaningless namespace pid, but two
   * different apps never share a binary.
   */
  const computeGroups = (): {
    groups: AppAudioGroup[];
    nameBySource: Map<string, string>;
  } => {
    const commByPid = new Map<number, string | undefined>();
    const commFor = (pid: number): string | undefined => {
      if (!commByPid.has(pid)) commByPid.set(pid, readComm(pid));
      return commByPid.get(pid);
    };
    const byKey = new Map<string, AppAudioGroup>();
    const nameBySource = new Map<string, string>();

    for (const source of sources) {
      const comm = source.pid > 0 ? commFor(source.pid) : undefined;
      const name = comm ?? binaryBySource.get(source.id) ?? source.name;
      nameBySource.set(source.id, name);

      const key = comm ? `pid:${source.pid}` : `name:${name}`;
      const group = byKey.get(key);
      if (group) group.sourceIds.push(source.id);
      else byKey.set(key, { pid: source.pid, name, sourceIds: [source.id] });
    }

    // Stable order for the picker across source churn.
    const groups = [...byKey.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    return { groups, nameBySource };
  };

  const getGroups = (): AppAudioGroup[] => computeGroups().groups;

  const applySelection = (): void => {
    if (!cap) return;
    let ids: string[] = [];
    if (selection.mode === "all") {
      // One fold for the whole pass — /proc reads are memoized in it.
      const { nameBySource } = computeGroups();
      const excluded = new Set(selection.exclusions ?? []);
      ids = sources
        .filter(
          (s) =>
            s.pid !== ownPid && !excluded.has(nameBySource.get(s.id) ?? s.name),
        )
        .map((s) => s.id);
    } else if (selection.mode === "ids") {
      const wanted = new Set(selection.ids ?? []);
      ids = sources.filter((s) => wanted.has(s.id)).map((s) => s.id);
    }
    cap.setSelected(ids);
    log(`audio selection: ${selection.mode}, ${ids.length} stream(s) tapped`);
  };

  if (cap) {
    cap.on("sources", (next) => {
      sources = next.filter((s) => s.kind === "application");
      // Stale binaries (vanished sources) never outlive their source.
      binaryBySource = new Map(
        [...binaryBySource].filter(([id]) =>
          sources.some((s) => s.id === id),
        ),
      );
      void resolveNamesThen(() => {
        applySelection();
        const groups = getGroups();
        log(`audio apps: ${groups.map((g) => g.name).join(", ") || "none"}`);
        for (const cb of groupListeners) cb(groups);
      });
    });
    cap.on("data", (frame) => {
      for (const cb of dataListeners) cb(frame);
    });
    cap.on("error", (err) => {
      log(`app audio error: ${err.message}`);
    });
  }

  /**
   * Sources whose comm failed (sandboxed: pid 0 or a namespace pid)
   * get their application.process.binary looked up before groups
   * publish — one pw-dump covers the batch, and absence of the dep
   * (plain unit tests) skips straight through.
   */
  async function resolveNamesThen(publish: () => void): Promise<void> {
    if (nodeBinaries) {
      const unresolved = sources.filter(
        (s) =>
          !(s.pid > 0 && readComm(s.pid) !== undefined) &&
          !binaryBySource.has(s.id),
      );
      if (unresolved.length > 0) {
        const found = await nodeBinaries(unresolved.map((s) => s.id));
        for (const [id, binary] of found) binaryBySource.set(id, binary);
      }
    }
    publish();
  }

  return {
    start() {
      if (!cap) return;
      // start() === false means the PipeWire connect failed — say
      // so; an empty picker with a silent failure is undiagnosable.
      const ok = cap.start();
      log(ok ? "app audio: start" : "app audio: start FAILED (PipeWire?)");
    },
    stop() {
      if (!cap) return;
      cap.stop();
      sources = [];
      for (const cb of groupListeners) cb([]);
      log("app audio: stop");
    },
    refresh() {
      if (!cap) return;
      cap.stop();
      cap.start();
      log("app audio: refresh");
    },
    getSources: () => [...sources],
    getGroups,
    onGroups(cb) {
      groupListeners.add(cb);
      cb(getGroups());
      return () => groupListeners.delete(cb);
    },
    setSelection(next) {
      selection = next;
      applySelection();
    },
    onData(cb) {
      dataListeners.add(cb);
      return () => dataListeners.delete(cb);
    },
  };
}
