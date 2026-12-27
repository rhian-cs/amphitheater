/**
 * Per-app audio feeder (5c): an AppAudioBridge (the Audio Layer,
 * AL2) taps apps (relay/appAudio) and forwards interleaved PCM
 * frames; this module drains them through the app-audio worklet
 * (client/public/app-audio-worklet.js — ours since AW2, glue over the
 * pure modules in public/app-audio/; unit-tested in
 * appAudioWorklet.test.ts and appAudioModules.test.ts) into a live
 * MediaStreamTrack — so app audio rides the normal produce path
 * exactly like tab audio. Derived from the predecessor's
 * createDesktopAudioTrack; the worklet does the real work.
 *
 * Failure policy: a feeder problem never kills the share — the
 * caller gets null and proceeds video-only, loudly logged.
 */

import type {
  AppAudioBridge,
  AudioTap,
  DesktopAudioFrame,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";

export type AppAudioTrack = {
  track: MediaStreamTrack;
  /** Full teardown: bridge stop + handler clear + graph close. */
  dispose: () => void;
};

/** The AudioContext surface the feeder touches (jsdom has none). */
export interface AudioContextLike {
  readonly state: string;
  readonly audioWorklet: { addModule(url: string): Promise<void> };
  resume(): Promise<void>;
  createMediaStreamDestination(): AudioNodeLike & {
    stream: { getAudioTracks(): MediaStreamTrack[] };
  };
  close(): Promise<void>;
}

interface AudioNodeLike {
  connect(node: AudioNodeLike): void;
  disconnect(): void;
}

export interface WorkletNodeLike extends AudioNodeLike {
  readonly port: {
    postMessage(message: unknown, transfer?: Transferable[]): void;
  };
}

export type AppAudioDeps = {
  /** The bridge the selection came from; tests inject a fake. */
  bridge: AppAudioBridge;
  createAudioContext?: () => AudioContextLike;
  createWorkletNode?: (ctx: AudioContextLike) => WorkletNodeLike;
};

/** The worklet entry; it registers `amphitheater-app-audio` (AW-D4). */
const WORKLET_URL = "/app-audio-worklet.js";

export async function createAppAudioTrack(
  selection: DesktopAudioSelection,
  deps: AppAudioDeps,
): Promise<AppAudioTrack | null> {
  const bridge = deps.bridge;
  if (selection.mode === "none") return null;

  const createAudioContext =
    deps.createAudioContext ??
    (() =>
      new AudioContext({ sampleRate: 48_000, latencyHint: "interactive" }));
  const createWorkletNode =
    deps.createWorkletNode ??
    ((ctx: AudioContextLike) =>
      new AudioWorkletNode(
        ctx as unknown as BaseAudioContext,
        "amphitheater-app-audio",
        {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions: { channels: 2 },
        },
      ) as unknown as WorkletNodeLike);

  let ctx: AudioContextLike | null = null;
  let node: WorkletNodeLike | null = null;
  let dest:
    | (AudioNodeLike & {
        stream: { getAudioTracks(): MediaStreamTrack[] };
      })
    | null = null;
  let disposed = false;
  let tap: AudioTap | null = null;

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    // Only THIS stream's tap (v7). The old contract's stopShareAudio()
    // untapped everything — fine with one stream, a disaster with
    // several: a feeder that failed before its graph came up would
    // have silenced a sibling's app audio on its way out.
    tap?.close();
    tap = null;
    // Each piece may already be gone — teardown is total, not fussy.
    try {
      node?.disconnect();
    } catch {
      /* already disconnected */
    }
    try {
      dest?.disconnect();
    } catch {
      /* already disconnected */
    }
    ctx?.close().catch(() => {});
  };

  try {
    ctx = createAudioContext();
    await ctx.audioWorklet.addModule(WORKLET_URL);
    node = createWorkletNode(ctx);
    dest = ctx.createMediaStreamDestination();
    node.connect(dest);

    let frames = 0;
    // The tap claims this selection on the daemon (the union with
    // every other open tap) and hands back this stream's own sink —
    // frames route to it by sourceId, so siblings' audio never leaks
    // in. Open, then sink, in one tick: no frame can land between.
    tap = bridge.openAudioTap(selection);
    tap.setHandler((frame: DesktopAudioFrame) => {
      if (!node || !frame.samples.length) return;
      if (++frames === 1) {
        console.info(
          `[app-audio] first frame: ${frame.channels}ch @ ${frame.sampleRate}`,
        );
      }
      // Transfer the buffer — it is the hot path, every ~21ms.
      node.port.postMessage(frame, [frame.samples.buffer as ArrayBuffer]);
    });

    if (ctx.state === "suspended") await ctx.resume();

    const track = dest.stream.getAudioTracks()[0];
    if (!track) throw new Error("MediaStreamDestination yielded no track");

    console.info(
      `[app-audio] track live (selection: ${JSON.stringify(selection)})`,
    );
    return { track, dispose };
  } catch (err) {
    dispose();
    console.warn("[app-audio] unavailable — sharing video-only:", err);
    return null;
  }
}
