import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  DesktopAudioFrame,
  DesktopAudioSelection,
  DesktopBridge,
} from "@amphi/shared/desktop";
import { createDesktopAudioTrack } from "./desktopAudio";
import type { AudioContextLike, WorkletNodeLike } from "./desktopAudio";

afterEach(() => {
  vi.restoreAllMocks();
});

function fakeTrack(): MediaStreamTrack {
  return { stop: () => {} } as unknown as MediaStreamTrack;
}

function fakeGraph() {
  const addModule = vi.fn(async () => {});
  const node = {
    port: { postMessage: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const track = fakeTrack();
  const dest = {
    stream: { getAudioTracks: () => [track] },
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const ctx = {
    state: "running",
    audioWorklet: { addModule },
    resume: vi.fn(async () => {}),
    createMediaStreamDestination: vi.fn(() => dest),
    close: vi.fn(async () => {}),
  };
  return { ctx, node, dest, addModule, track };
}

function fakeBridge() {
  const calls = {
    started: [] as DesktopAudioSelection[],
    stopped: 0,
    handlers: [] as (((f: DesktopAudioFrame) => void) | null)[],
  };
  return {
    calls,
    bridge: {
      isDesktop: true,
      platform: "linux",
      appVersion: "0",
      getAuthToken: async () => "",
      storeAuthToken: async () => {},
      clearAuthToken: async () => {},
      getDesktopNotices: async () => "",
      getAudioApps: async () => [],
      refreshAudioApps: async () => [],
      onAudioApps: () => () => {},
      startShareAudio: (selection: DesktopAudioSelection) => {
        calls.started.push(selection);
      },
      stopShareAudio: () => {
        calls.stopped++;
      },
      setAudioDataHandler: (cb: ((f: DesktopAudioFrame) => void) | null) => {
        calls.handlers.push(cb);
      },
    } satisfies DesktopBridge,
  };
}

const SELECTION: DesktopAudioSelection = { mode: "ids", ids: ["80"] };

describe("createDesktopAudioTrack", () => {
  it("attaches nothing without a bridge or a real selection", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { bridge } = fakeBridge();

    expect(
      await createDesktopAudioTrack({ mode: "none" }, { bridge }),
    ).toBeNull();
    expect(warn).not.toHaveBeenCalled();

    // A real selection with no bridge behind it is a wiring bug —
    // loud, never a silent video-only share.
    expect(
      await createDesktopAudioTrack(SELECTION, { bridge: undefined }),
    ).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("no audio bridge"),
    );
  });

  it("builds the graph, taps, and returns the live track", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const graph = fakeGraph();
    const { bridge, calls } = fakeBridge();


    const result = await createDesktopAudioTrack(SELECTION, {
      bridge,
      createAudioContext: () => graph.ctx as unknown as AudioContextLike,
      createWorkletNode: () => graph.node as unknown as WorkletNodeLike,
    });

    expect(result?.track).toBe(graph.track);
    expect(graph.addModule).toHaveBeenCalledWith("/app-audio-worklet.js");
    expect(graph.node.connect).toHaveBeenCalledWith(graph.dest);
    expect(calls.started).toEqual([SELECTION]);
    expect(info).toHaveBeenCalledWith(
      expect.stringContaining("track live"),
    );

    // The frame sink posts straight through to the worklet.
    const handler = calls.handlers.at(-1);
    expect(handler).toBeTypeOf("function");
    const frame: DesktopAudioFrame = {
      sourceId: "80",
      samples: new Float32Array([0.5, -0.5]),
      channels: 2,
      sampleRate: 48000,
    };
    handler?.(frame);
    expect(graph.node.port.postMessage).toHaveBeenCalledWith(
      frame,
      expect.any(Array),
    );

    // Teardown is total and idempotent.
    result?.dispose();
    result?.dispose();
    expect(calls.stopped).toBe(1);
    expect(calls.handlers.at(-1)).toBeNull();
    expect(graph.node.disconnect).toHaveBeenCalledTimes(1);
    expect(graph.dest.disconnect).toHaveBeenCalledTimes(1);
    expect(graph.ctx.close).toHaveBeenCalledTimes(1);
  });

  it("returns null (video-only share) when the graph fails, tapping stopped", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const graph = fakeGraph();
    graph.addModule.mockRejectedValue(new Error("no worklet"));
    const { bridge, calls } = fakeBridge();

    const result = await createDesktopAudioTrack(SELECTION, {
      bridge,
      createAudioContext: () => graph.ctx as unknown as AudioContextLike,
      createWorkletNode: () => graph.node as unknown as WorkletNodeLike,
    });

    expect(result).toBeNull();
    expect(warn).toHaveBeenCalled();
    // Whatever got started is unwound — no orphaned tap.
    expect(calls.stopped).toBe(1);
    expect(calls.handlers.at(-1)).toBeNull();
  });
});
