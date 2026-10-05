import { afterEach, describe, expect, it } from "vitest";
import {
  createAppAudio,
  tagOwnStreams,
  type AppAudioGroup,
  type AudioCaptureCtor,
  type AudioSourceLike,
  type AudioFrameLike,
} from "../src/relay/appAudio.js";

const SAVED_PULSE_PROP = process.env.PULSE_PROP;

/** Names resolve through an async lookup before groups publish. */
const flush = (): Promise<void> => new Promise((r) => setTimeout(r));

afterEach(() => {
  if (SAVED_PULSE_PROP === undefined) delete process.env.PULSE_PROP;
  else process.env.PULSE_PROP = SAVED_PULSE_PROP;
});

/** Fake addon: records taps, lets tests emit events. */
class FakeCapture {
  started = false;
  stopped = false;
  selected: string[][] = [];
  private sourceCbs = new Set<(s: AudioSourceLike[]) => void>();
  private dataCbs = new Set<(f: AudioFrameLike) => void>();
  private errorCbs = new Set<(e: Error) => void>();

  start() {
    this.started = true;
    return true;
  }
  stop() {
    this.stopped = true;
  }
  listSources() {
    return [];
  }
  setSelected(ids: string[]) {
    this.selected.push([...ids]);
  }
  on(event: string, cb: (value: unknown) => void) {
    const set =
      event === "sources" ? this.sourceCbs
      : event === "data" ? this.dataCbs
      : this.errorCbs;
    set.add(cb as never);
    return () => set.delete(cb as never);
  }

  emitSources(sources: AudioSourceLike[]) {
    for (const cb of this.sourceCbs) cb(sources);
  }
  emitData(frame: AudioFrameLike) {
    for (const cb of this.dataCbs) cb(frame);
  }
  emitError(err: Error) {
    for (const cb of this.errorCbs) cb(err);
  }

  get lastSelected() {
    return this.selected.at(-1) ?? [];
  }
}

/** Fixture: Spotify-like unknown pid, two-stream firefox, own playback. */
const SOURCES: AudioSourceLike[] = [
  { id: "80", name: "WebRTC PipeWire Stream", pid: 100, kind: "application" },
  { id: "81", name: "Chromium audio", pid: 100, kind: "application" },
  { id: "90", name: "Spotify", pid: 0, kind: "application" },
  { id: "95", name: "playback", pid: 42, kind: "application" },
  // Never a source: kind must be application.
  { id: "99", name: "monitor", pid: 50, kind: "monitor" },
];

function makeAudio(
  comm: Record<number, string> = {},
  binaries: Record<string, string> = {},
) {
  const fake = new FakeCapture();
  const logs: string[] = [];
  // A constructor whose instances ARE the fake (an object returned
  // from a ctor wins over `this`) — createAppAudio constructs once,
  // at creation, so load failures surface there by design.
  const Capture = function () {
    return fake;
  } as unknown as AudioCaptureCtor;
  const lookedUp: string[][] = [];
  const audio = createAppAudio({
    loadCapture: () => Capture,
    readComm: (pid) => comm[pid],
    nodeBinaries: async (ids) => {
      lookedUp.push([...ids]);
      return new Map(
        Object.entries(binaries).filter(([id]) => (ids as string[]).includes(id)),
      );
    },
    ownPid: 42,
    log: (message) => logs.push(message),
  });
  return { audio, fake, logs, lookedUp };
}

describe("tagOwnStreams", () => {
  it("tags PULSE_PROP with our pid on linux", () => {
    delete process.env.PULSE_PROP;
    tagOwnStreams();
    expect(process.env.PULSE_PROP).toContain(
      `application.process.id=${process.pid}`,
    );
  });

  it("is a no-op off linux", () => {
    const saved = process.platform;
    Object.defineProperty(process, "platform", { value: "win32" });
    try {
      delete process.env.PULSE_PROP;
      tagOwnStreams();
      expect(process.env.PULSE_PROP).toBeUndefined();
    } finally {
      Object.defineProperty(process, "platform", { value: saved });
    }
  });
});

describe("createAppAudio grouping", () => {
  it("folds by pid, resolves names from /proc, falls back for unknowns", () => {
    const { audio, fake } = makeAudio({ 100: "firefox", 42: "electron" });
    fake.emitSources(SOURCES);
    expect(audio.getGroups()).toEqual([
      { pid: 42, name: "electron", sourceIds: ["95"] },
      { pid: 100, name: "firefox", sourceIds: ["80", "81"] },
      { pid: 0, name: "Spotify", sourceIds: ["90"] },
    ] satisfies AppAudioGroup[]);
  });

  it("falls back to the self-reported name when comm is unreadable", async () => {
    const { audio, fake } = makeAudio(); // no comm entries at all
    fake.emitSources(SOURCES);
    await flush();
    // Without comm (and no binary prop), each stream keeps its own
    // self-report — grouping by name is the honest key left.
    const bySelfName = audio.getGroups().find((g) => g.sourceIds.includes("80"));
    expect(bySelfName?.name).toBe("WebRTC PipeWire Stream");
  });
});

describe("createAppAudio sandboxed naming (Flatpak et al)", () => {
  // Discord's voice via the sandbox proxy: self-report is
  // Chromium's, pid is from inside the app's namespace (142 does
  // not exist on the host), binary says the truth.
  const VOICE: AudioSourceLike = {
    id: "131",
    name: "WEBRTC VoiceEngine",
    pid: 142,
    kind: "application",
  };
  const MEDIA: AudioSourceLike = {
    id: "126",
    name: "Chromium",
    pid: 143,
    kind: "application",
  };

  it("names sandboxed sources by application.process.binary", async () => {
    const { audio, fake, lookedUp } = makeAudio(
      {},
      { "131": "Discord", "126": "Discord" },
    );
    fake.emitSources([VOICE, MEDIA]);
    await new Promise((r) => setTimeout(r)); // names resolve, then publish
    const groups = audio.getGroups();
    expect(groups).toEqual([
      { pid: 142, name: "Discord", sourceIds: ["131", "126"] },
    ]);
    // One batched lookup for every unresolved source.
    expect(lookedUp).toEqual([["131", "126"]]);
  });

  it("folds different namespace pids of one app into one group", async () => {
    const { audio, fake } = makeAudio({}, { "131": "Discord", "99": "Discord" });
    fake.emitSources([VOICE]);
    await new Promise((r) => setTimeout(r));
    fake.emitSources([
      VOICE,
      { id: "99", name: "WEBRTC VoiceEngine", pid: 999, kind: "application" },
    ]);
    await new Promise((r) => setTimeout(r));
    expect(audio.getGroups()).toEqual([
      { pid: 142, name: "Discord", sourceIds: ["131", "99"] },
    ]);
  });

  it("keeps comm names when they resolve (no pw-dump needed)", async () => {
    const { audio, fake, lookedUp } = makeAudio({ 100: "firefox" });
    fake.emitSources(SOURCES);
    await new Promise((r) => setTimeout(r));
    expect(audio.getGroups().map((g) => g.name)).toContain("firefox");
    // Only the comm-unresolvable sources were looked up.
    expect(lookedUp.flat()).not.toContain("80");
  });
});

describe("createAppAudio selection", () => {
  it("'all' taps everything except our own playback", () => {
    const { audio, fake } = makeAudio({ 100: "firefox" });
    fake.emitSources(SOURCES);
    audio.setSelection({ mode: "all" });
    expect(fake.lastSelected).toEqual(["80", "81", "90"]);
  });

  it("'all' exclusions match comm-resolved group names", () => {
    const { audio, fake } = makeAudio({ 100: "firefox" });
    fake.emitSources(SOURCES);
    audio.setSelection({ mode: "all", exclusions: ["firefox"] });
    expect(fake.lastSelected).toEqual(["90"]);
  });

  it("'ids' taps exactly the known ids and ignores the rest", () => {
    const { audio, fake } = makeAudio();
    fake.emitSources(SOURCES);
    audio.setSelection({ mode: "ids", ids: ["81", "90", "999"] });
    expect(fake.lastSelected).toEqual(["81", "90"]);
  });

  it("'none' taps nothing", () => {
    const { audio, fake } = makeAudio();
    fake.emitSources(SOURCES);
    audio.setSelection({ mode: "none" });
    expect(fake.lastSelected).toEqual([]);
  });

  it("re-applies the selection whenever sources change", async () => {
    const { audio, fake } = makeAudio();
    audio.setSelection({ mode: "all" });
    fake.emitSources(SOURCES);
    const newcomer: AudioSourceLike = {
      id: "77",
      name: "New app",
      pid: 200,
      kind: "application",
    };
    fake.emitSources([...SOURCES, newcomer]);
    await flush();
    expect(fake.lastSelected).toContain("77");
    expect(fake.lastSelected).not.toContain("95"); // own pid stays excluded
  });
});

describe("createAppAudio events", () => {
  it("onGroups fires immediately and on change, with the unsubscriber", async () => {
    const { audio, fake } = makeAudio();
    const seen: AppAudioGroup[][] = [];
    const off = audio.onGroups((groups) => seen.push(groups));
    fake.emitSources(SOURCES);
    await flush();
    off();
    fake.emitSources([]);
    await flush();
    expect(seen).toHaveLength(2);
    expect(seen[0]).toEqual([]);
    const afterChange = seen[1]!;
    // No comm, no binary: every stream keeps its self-report, so
    // the two pid-100 streams split by name (the honest key left).
    expect(afterChange.map((g) => g.name)).toEqual([
      "Chromium audio",
      "playback",
      "Spotify",
      "WebRTC PipeWire Stream",
    ]);
  });

  it("onData pipes frames and unsubscribes", () => {
    const { audio, fake } = makeAudio();
    const frames: AudioFrameLike[] = [];
    const off = audio.onData((frame) => frames.push(frame));
    fake.emitData({
      sourceId: "80",
      samples: new Float32Array([0, 0]),
      channels: 2,
      sampleRate: 48000,
    });
    off();
    fake.emitData({
      sourceId: "80",
      samples: new Float32Array([1, 1]),
      channels: 2,
      sampleRate: 48000,
    });
    expect(frames).toHaveLength(1);
  });

  it("logs errors, start, stop, apps, and selections", async () => {
    const { audio, fake, logs } = makeAudio({ 100: "firefox" });
    audio.start();
    audio.setSelection({ mode: "all" });
    fake.emitSources(SOURCES);
    await flush();
    fake.emitError(new Error("pw boom"));
    audio.stop();
    expect(logs).toContain("app audio: start");
    expect(logs).toContain("app audio: stop");
    expect(logs).toContain("app audio error: pw boom");
    expect(logs.some((l) => l.includes("firefox, playback, Spotify"))).toBe(
      true,
    );
    expect(logs.some((l) => l.includes("3 stream(s) tapped"))).toBe(true);
  });
});

describe("createAppAudio refresh + start failures", () => {
  it("refresh stops and starts the addon (full re-enumeration)", () => {
    const { audio, fake, logs } = makeAudio();
    audio.start();
    fake.started = false;
    audio.refresh();
    expect(fake.started).toBe(true);
    expect(fake.stopped).toBe(true);
    expect(logs).toContain("app audio: refresh");
  });

  it("logs a FAILED start instead of a silent empty picker", () => {
    const fake = new FakeCapture();
    const logs: string[] = [];
    fake.start = () => false; // PipeWire refused
    const Capture = function () {
      return fake;
    } as unknown as AudioCaptureCtor;
    const audio = createAppAudio({
      loadCapture: () => Capture,
      readComm: () => undefined,
      ownPid: 1,
      log: (message) => logs.push(message),
    });
    audio.start();
    expect(logs).toContain("app audio: start FAILED (PipeWire?)");
  });
});

describe("createAppAudio without a usable addon", () => {
  it("degrades to an empty session instead of throwing", () => {
    const logs: string[] = [];
    const audio = createAppAudio({
      loadCapture: () => {
        throw new Error("no prebuilt for this platform");
      },
      readComm: () => undefined,
      ownPid: 1,
      log: (message) => logs.push(message),
    });
    expect(() => {
      audio.start();
      audio.setSelection({ mode: "all" });
      audio.stop();
    }).not.toThrow();
    expect(audio.getGroups()).toEqual([]);
    expect(logs[0]).toContain("app audio unavailable");
  });
});
