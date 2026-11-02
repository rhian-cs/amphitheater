/**
 * Desktop per-app audio feeder (5c): the main process taps apps
 * (relay/appAudio) and forwards interleaved PCM frames over the
 * bridge; this module drains them through the vendored upstream
 * worklet (client/public/app-audio-worklet.js) into a live
 * MediaStreamTrack — so app audio rides the normal produce path
 * exactly like tab audio. Derived from the predecessor's
 * createDesktopAudioTrack; the worklet does the real work.
 *
 * Failure policy: a feeder problem never kills the share — the
 * caller gets null and proceeds video-only, loudly logged.
 */

import type {
  AppAudioBridge,
  DesktopAudioFrame,
  DesktopAudioSelection,
} from "@amphi/shared/desktop";
import { desktopBridge } from "../desktop";

export type DesktopAudioTrack = {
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

export type DesktopAudioDeps = {
  /** Defaults to the live bridge; tests inject a fake. */
  bridge?: AppAudioBridge;
  createAudioContext?: () => AudioContextLike;
  createWorkletNode?: (ctx: AudioContextLike) => WorkletNodeLike;
};

const WORKLET_URL = "/app-audio-worklet.js";

export async function createDesktopAudioTrack(
  selection: DesktopAudioSelection,
  deps: DesktopAudioDeps = {},
): Promise<DesktopAudioTrack | null> {
  const bridge = deps.bridge ?? desktopBridge();
  if (selection.mode === "none") return null;
  if (!bridge) {
    // A selection without a bridge is a wiring bug upstream — the
    // picker offered apps no feeder ever saw. Say it, don't hide it.
    console.warn("[desktop-audio] no audio bridge — sharing video-only");
    return null;
  }

  const createAudioContext =
    deps.createAudioContext ??
    (() =>
      new AudioContext({ sampleRate: 48_000, latencyHint: "interactive" }));
  const createWorkletNode =
    deps.createWorkletNode ??
    ((ctx: AudioContextLike) =>
      new AudioWorkletNode(
        ctx as unknown as BaseAudioContext,
        "relay-app-audio",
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

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    bridge.stopShareAudio();
    bridge.setAudioDataHandler(null);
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
    bridge.setAudioDataHandler((frame: DesktopAudioFrame) => {
      if (!node || !frame.samples.length) return;
      if (++frames === 1) {
        console.info(
          `[desktop-audio] first frame: ${frame.channels}ch @ ${frame.sampleRate}`,
        );
      }
      // Transfer the buffer — it is the hot path, every ~21ms.
      node.port.postMessage(frame, [frame.samples.buffer as ArrayBuffer]);
    });

    bridge.startShareAudio(selection);
    if (ctx.state === "suspended") await ctx.resume();

    const track = dest.stream.getAudioTracks()[0];
    if (!track) throw new Error("MediaStreamDestination yielded no track");

    console.info(
      `[desktop-audio] track live (selection: ${JSON.stringify(selection)})`,
    );
    return { track, dispose };
  } catch (err) {
    dispose();
    console.warn("[desktop-audio] unavailable — sharing video-only:", err);
    return null;
  }
}
