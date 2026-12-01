import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  AppAudioBridge,
  AudioTap,
  DesktopAudioFrame,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";
import { createAppAudioTrack } from "./appAudio";
import type { AudioContextLike, WorkletNodeLike } from "./appAudio";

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

/** A bridge that records every tap it hands out — open, sink, close —
 *  so a test can see exactly which taps a feeder touched. */
function fakeBridge() {
  const taps: Array<{
    selection: DesktopAudioSelection;
    handler: ((frame: DesktopAudioFrame) => void) | null;
    closes: number;
  }> = [];
  const bridge: AppAudioBridge = {
    getAudioApps: async () => [],
    refreshAudioApps: async () => [],
    onAudioApps: () => () => {},
    openAudioTap: (selection) => {
      const record: {
        selection: DesktopAudioSelection;
        handler: ((frame: DesktopAudioFrame) => void) | null;
        closes: number;
      } = { selection, handler: null, closes: 0 };
      taps.push(record);
      const tap: AudioTap = {
        setHandler: (cb) => {
          record.handler = cb;
        },
        close: () => {
          record.closes++;
        },
      };
      return tap;
    },
  };
  return { bridge, taps };
}

const SELECTION: DesktopAudioSelection = { mode: "ids", ids: ["80"] };

const FRAME: DesktopAudioFrame = {
  sourceId: "80",
  samples: new Float32Array([0.5, -0.5]),
  channels: 2,
  sampleRate: 48000,
};

describe("createAppAudioTrack", () => {
  it("attaches nothing for a none selection", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { bridge, taps } = fakeBridge();

    expect(await createAppAudioTrack({ mode: "none" }, { bridge })).toBeNull();
    expect(warn).not.toHaveBeenCalled();
    expect(taps).toHaveLength(0);
  });

  it("builds the graph, opens ONE tap with the selection, and returns the live track", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const graph = fakeGraph();
    const { bridge, taps } = fakeBridge();

    const result = await createAppAudioTrack(SELECTION, {
      bridge,
      createAudioContext: () => graph.ctx as unknown as AudioContextLike,
      createWorkletNode: () => graph.node as unknown as WorkletNodeLike,
    });

    expect(result?.track).toBe(graph.track);
    expect(graph.addModule).toHaveBeenCalledWith("/app-audio-worklet.js");
    expect(graph.node.connect).toHaveBeenCalledWith(graph.dest);

    // The tap is this stream's: its selection, its own sink.
    expect(taps).toHaveLength(1);
    expect(taps[0].selection).toEqual(SELECTION);
    expect(info).toHaveBeenCalledWith(expect.stringContaining("track live"));

    // The frame sink posts straight through to the worklet.
    const handler = taps[0].handler;
    expect(handler).toBeTypeOf("function");
    handler?.(FRAME);
    expect(graph.node.port.postMessage).toHaveBeenCalledWith(
      FRAME,
      expect.any(Array),
    );

    // Teardown is total and idempotent: the tap closes exactly once.
    result?.dispose();
    result?.dispose();
    expect(taps[0].closes).toBe(1);
    expect(graph.node.disconnect).toHaveBeenCalledTimes(1);
    expect(graph.dest.disconnect).toHaveBeenCalledTimes(1);
    expect(graph.ctx.close).toHaveBeenCalledTimes(1);
  });

  it("returns null (video-only share) when the graph fails — no tap was ever opened", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const graph = fakeGraph();
    graph.addModule.mockRejectedValue(new Error("no worklet"));
    const { bridge, taps } = fakeBridge();

    const result = await createAppAudioTrack(SELECTION, {
      bridge,
      createAudioContext: () => graph.ctx as unknown as AudioContextLike,
      createWorkletNode: () => graph.node as unknown as WorkletNodeLike,
    });

    expect(result).toBeNull();
    expect(warn).toHaveBeenCalled();
    // The tap opens after the graph, so a failed graph leaves no
    // orphaned tap behind.
    expect(taps).toHaveLength(0);
  });

  it("a failed feeder never touches a sibling's tap (v7)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const graph = fakeGraph();
    graph.addModule.mockRejectedValue(new Error("no worklet"));
    const { bridge, taps } = fakeBridge();

    // Stream A is live and tapping; B's feeder fails on the same bridge.
    const sibling = bridge.openAudioTap({ mode: "ids", ids: ["5"] });
    sibling.setHandler(() => {});

    expect(
      await createAppAudioTrack(SELECTION, {
        bridge,
        createAudioContext: () => graph.ctx as unknown as AudioContextLike,
        createWorkletNode: () => graph.node as unknown as WorkletNodeLike,
      }),
    ).toBeNull();

    // Under the old contract dispose() called stopShareAudio(), which
    // untapped EVERYTHING — B's failure would have silenced A.
    expect(taps[0].closes).toBe(0);
    expect(taps[0].handler).not.toBeNull();
  });

  it("two feeders on one bridge each get their own tap, closed apart (v7)", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { bridge, taps } = fakeBridge();
    const deps = (graph: ReturnType<typeof fakeGraph>) => ({
      bridge,
      createAudioContext: () => graph.ctx as unknown as AudioContextLike,
      createWorkletNode: () => graph.node as unknown as WorkletNodeLike,
    });

    const a = await createAppAudioTrack(
      { mode: "ids", ids: ["5"] },
      deps(fakeGraph()),
    );
    const b = await createAppAudioTrack(
      { mode: "ids", ids: ["70"] },
      deps(fakeGraph()),
    );

    expect(taps.map((tap) => tap.selection.ids)).toEqual([["5"], ["70"]]);
    expect(a?.track).not.toBe(b?.track);

    a?.dispose();
    expect(taps[0].closes).toBe(1);
    expect(taps[1].closes).toBe(0);
  });
});
