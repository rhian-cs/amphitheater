import { afterEach, describe, expect, it } from "vitest";
import {
  createAppAudio,
  tagOwnStreams,
  type AppAudioGroup,
  type AudioCaptureCtor,
  type AudioCaptureLike,
  type AudioSourceLike,
  type AudioFrameLike,
} from "../src/relay/appAudio.js";

const SAVED_PULSE_PROP = process.env.PULSE_PROP;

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

function makeAudio(comm: Record<number, string> = {}) {
  const fake = new FakeCapture();
  const logs: string[] = [];
  // A constructor whose instances ARE the fake (an object returned
  // from a ctor wins over `this`) — createAppAudio constructs once,
  // at creation, so load failures surface there by design.
  const Capture = function () {
    return fake;
  } as unknown as AudioCaptureCtor;
  const audio = createAppAudio({
    loadCapture: () => Capture,
    readComm: (pid) => comm[pid],
    ownPid: 42,
    log: (message) => logs.push(message),
  });
  return { audio, fake, logs };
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

  it("falls back to the self-reported name when comm is unreadable", () => {
    const { audio, fake } = makeAudio(); // no comm entries at all
    fake.emitSources(SOURCES);
    const pid100 = audio.getGroups().find((g) => g.pid === 100);
    expect(pid100?.name).toBe("WebRTC PipeWire Stream");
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

  it("re-applies the selection whenever sources change", () => {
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
    expect(fake.lastSelected).toContain("77");
    expect(fake.lastSelected).not.toContain("95"); // own pid stays excluded
  });
});

describe("createAppAudio events", () => {
  it("onGroups fires immediately and on change, with the unsubscriber", () => {
    const { audio, fake } = makeAudio();
    const seen: AppAudioGroup[][] = [];
    const off = audio.onGroups((groups) => seen.push(groups));
    fake.emitSources(SOURCES);
    off();
    fake.emitSources([]);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toEqual([]);
    const afterChange = seen[1]!;
    expect(afterChange.map((g) => g.name)).toEqual([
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

  it("logs errors, start, stop, apps, and selections", () => {
    const { audio, fake, logs } = makeAudio({ 100: "firefox" });
    audio.start();
    audio.setSelection({ mode: "all" });
    fake.emitSources(SOURCES);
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
