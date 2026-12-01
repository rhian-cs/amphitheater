// @vitest-environment jsdom
import { SHARE_PROFILES } from "./shareProfile";

import { afterEach, describe, expect, it, vi } from "vitest";
import { isShareId, type ServerMessage } from "@amphi/shared/protocol";
import type {
  AppAudioBridge,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";
import { createAppAudioTrack } from "./appAudio";
import {
  defaultCapture,
  startScreenShare,
  ShareError,
  type DeviceLike,
  type ShareTransport,
} from "./shareClient";

// The feeder is appAudio's business — here only the handoff is
// pinned: what selection and bridge the default attachAudio builds it from.
vi.mock("./appAudio", () => ({
  createAppAudioTrack: vi.fn(async () => null),
}));

/**
 * Fakes mirroring the mediasoup-client contract shareClient relies on:
 * transport.produce() emits "connect" once, then "produce" per track,
 * and resolves only once the app (here: the scripted wire) answers.
 */

class FakeTrack extends EventTarget {
  stopped = false;
  readonly kind: string;
  readonly id: string;

  constructor(kind: string, id: string) {
    super();
    this.kind = kind;
    this.id = id;
  }

  stop(): void {
    this.stopped = true;
  }

  end(): void {
    this.dispatchEvent(new Event("ended"));
  }
}

function fakeStream(...kinds: string[]): {
  stream: MediaStream;
  tracks: FakeTrack[];
} {
  const tracks = kinds.map((kind, i) => new FakeTrack(kind, `${kind}-${i}`));

  return {
    stream: { getTracks: () => [...tracks] } as unknown as MediaStream,
    tracks,
  };
}

type ConnectListener = (
  args: { dtlsParameters: object },
  callback: () => void,
  errback: (error: Error) => void,
) => void;

type ProduceListener = (
  args: { kind: string; rtpParameters: object },
  callback: (args: { id: string }) => void,
  errback: (error: Error) => void,
) => void;

class FakeSendTransport {
  private connectListener: ConnectListener | null = null;
  private produceListener: ProduceListener | null = null;
  private connected = false;

  closed = false;
  createOptions: object | null = null;
  produceCalls: { track: MediaStreamTrack; encodings?: object[] }[] = [];

  on(event: "connect", listener: ConnectListener): void;
  on(event: "produce", listener: ProduceListener): void;
  on(
    event: "connect" | "produce",
    listener: ConnectListener | ProduceListener,
  ): void {
    if (event === "connect") this.connectListener = listener as ConnectListener;
    else this.produceListener = listener as ProduceListener;
  }

  async produce(options: {
    track: MediaStreamTrack;
    encodings?: { maxBitrate: number }[];
  }): Promise<{ id: string; close(): void }> {
    this.produceCalls.push(options);

    if (!this.connected) {
      this.connected = true;

      await new Promise<void>((resolve, reject) => {
        this.connectListener?.(
          { dtlsParameters: { dtls: true } },
          resolve,
          (error) => reject(error),
        );
      });
    }

    const kind = (options.track as unknown as FakeTrack).kind;

    return new Promise<{ id: string; close(): void }>((resolve, reject) => {
      this.produceListener?.(
        { kind, rtpParameters: { rtp: true } },
        (args) => resolve({ id: args.id, close() {} }),
        (error) => reject(error),
      );
    });
  }

  close(): void {
    this.closed = true;
  }
}

function fakeDevice(transport: FakeSendTransport): DeviceLike {
  return {
    async load() {},
    createSendTransport(options) {
      transport.createOptions = options;

      return transport;
    },
  };
}

/** Scripted wire: replies (or rejections) per request type, in order. */
function fakeWire(opts?: {
  onProduce?: (kind: string) => string | Error | undefined;
}) {
  const sent: unknown[] = [];
  let producerCount = 0;

  const wire: ShareTransport = {
    request: (message) => {
      sent.push(message);

      switch (message.type) {
        case "get-router-capabilities":
          return Promise.resolve({
            type: "router-capabilities",
            rtpCapabilities: { caps: true },
          });
        case "create-transport":
          return Promise.resolve({
            type: "transport-created",
            direction: "send",
            transportId: "t1",
            iceParameters: { ice: 1 },
            iceCandidates: [{ candidate: 1 }],
            dtlsParameters: { dtls: 1 },
          } satisfies ServerMessage);
        case "connect-transport":
          return Promise.resolve({
            type: "transport-connected",
            transportId: "t1",
          });
        case "produce": {
          producerCount += 1;

          const scripted = opts?.onProduce?.(message.kind);

          if (scripted instanceof Error) return Promise.reject(scripted);

          return Promise.resolve({
            type: "produced",
            producerId: scripted ?? `p${producerCount}`,
            kind: message.kind,
          });
        }
        default:
          return Promise.reject(
            new Error(`unscripted request: ${message.type}`),
          );
      }
    },
    send: (message) => {
      sent.push(message);
    },
  };

  return { wire, sent };
}

function types(sent: unknown[]): string[] {
  return sent.map((message) => (message as { type: string }).type);
}

/** The AppAudioBridge surface — identity is all the threading needs. */
function fakeAudioBridge(): AppAudioBridge {
  return {
    getAudioApps: async () => [],
    refreshAudioApps: async () => [],
    onAudioApps: () => () => {},
    startShareAudio: () => {},
    stopShareAudio: () => {},
    setAudioDataHandler: () => {},
  };
}

function startedShare(
  stream: MediaStream,
  transport: FakeSendTransport = new FakeSendTransport(),
) {
  const { wire, sent } = fakeWire();

  return {
    sent,
    transport,
    attempt: startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(transport),
    }),
  };
}

describe("the default per-app feeder (the bridge rides along)", () => {
  afterEach(() => {
    vi.mocked(createAppAudioTrack).mockClear();
  });

  it("builds the feeder from the selection AND the bridge — the layer path", async () => {
    const { stream } = fakeStream("video");
    const { wire } = fakeWire();
    const bridge = fakeAudioBridge();
    const audio: DesktopAudioSelection = { mode: "ids", ids: ["80"] };

    // The mocked feeder answers null (video-only) — what's pinned
    // here is the arguments it was built with, not its graph.
    await startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(new FakeSendTransport()),
      audio,
      bridge,
    });

    expect(createAppAudioTrack).toHaveBeenCalledWith(audio, {
      bridge,
    });
  });

  it("never builds a feeder without an audio selection", async () => {
    const { stream } = fakeStream("video");
    const { wire } = fakeWire();

    await startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(new FakeSendTransport()),
      bridge: fakeAudioBridge(),
    });

    expect(createAppAudioTrack).not.toHaveBeenCalled();
  });

  it("a selection without a bridge is loud and video-only", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { stream } = fakeStream("video");
    const { wire } = fakeWire();

    await startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(new FakeSendTransport()),
      audio: { mode: "ids", ids: ["80"] },
    });

    expect(createAppAudioTrack).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("selection without a bridge"),
    );
  });
});

describe("startScreenShare", () => {
  it("captures, connects once, and produces every track in order", async () => {
    const { stream } = fakeStream("video", "audio");
    const run = startedShare(stream);

    const share = await run.attempt;

    expect(types(run.sent)).toEqual([
      "get-router-capabilities",
      "create-transport",
      "connect-transport",
      "produce",
      "produce",
    ]);
    expect((run.sent[3] as { kind: string }).kind).toBe("video");
    expect((run.sent[4] as { kind: string }).kind).toBe("audio");
    expect(run.transport.createOptions).toMatchObject({ id: "t1" });

    // v7: the send transport is created FOR the share, under the id
    // the share then exposes — a pattern-valid, non-empty string.
    expect(run.sent[1]).toMatchObject({
      type: "create-transport",
      direction: "send",
      shareId: share.shareId,
    });
    expect(isShareId(share.shareId)).toBe(true);
    expect(share.stream).toBe(stream);
  });

  it("declares the profile's fps target on the video produce only", async () => {
    const { stream } = fakeStream("video", "audio");
    // startedShare shares at 1080p30 — its ideal fps is the target.
    const run = startedShare(stream);

    await run.attempt;

    expect(run.sent[3]).toMatchObject({ kind: "video", targetFps: 30 });
    expect(run.sent[4]).toMatchObject({ kind: "audio" });
    expect(run.sent[4]).not.toHaveProperty("targetFps");
  });

  it("stop tears everything down exactly once and announces the end", async () => {
    const { stream, tracks } = fakeStream("video", "audio");
    const run = startedShare(stream);
    const share = await run.attempt;

    const ended = vi.fn();
    share.onEnded(ended);

    share.stop();
    share.stop(); // idempotent

    expect(
      types(run.sent).filter((type) => type === "stop-produce"),
    ).toHaveLength(2);
    expect(tracks.every((track) => track.stopped)).toBe(true);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it("a track ending on its own (browser stop bar) stops the share", async () => {
    const { stream, tracks } = fakeStream("video");
    const run = startedShare(stream);
    const share = await run.attempt;

    const ended = vi.fn();
    share.onEnded(ended);

    tracks[0].end();

    expect(types(run.sent)).toContain("stop-produce");
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it("swallows a dismissed picker (NotAllowedError) as capture-cancelled", async () => {
    const { wire, sent } = fakeWire();

    const attempt = startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () =>
        Promise.reject(
          new DOMException("Permission denied", "NotAllowedError"),
        ),
    });

    await expect(attempt).rejects.toMatchObject({ code: "capture-cancelled" });
    expect(sent).toEqual([]);
  });

  it("still surfaces real capture failures as capture-failed", async () => {
    const { wire, sent } = fakeWire();

    const attempt = startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.reject(new DOMException("", "NotFoundError")),
    });

    await expect(attempt).rejects.toMatchObject({ code: "capture-failed" });
    expect(sent).toEqual([]);
  });

  it("a missing mediaDevices (headless Chromium, insecure context) is a real failure", async () => {
    const { wire, sent } = fakeWire();

    // jsdom ships no navigator.mediaDevices either — same shape as a
    // headless browser, so the DEFAULT capture dependency hits it.
    const attempt = startScreenShare(wire);

    await expect(attempt).rejects.toMatchObject({ code: "capture-failed" });
    expect(sent).toEqual([]);
  });

  it("already-shared from the server fails the share and stops the tracks", async () => {
    const { stream, tracks } = fakeStream("video");
    const { wire, sent } = fakeWire();

    // create-transport is the only request that must fail here
    const originalRequest = wire.request;
    wire.request = (message) =>
      message.type === "create-transport"
        ? Promise.reject("already-shared")
        : originalRequest(message);

    const attempt = startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(new FakeSendTransport()),
    });

    await expect(attempt).rejects.toMatchObject({ code: "already-shared" });
    expect(types(sent)).not.toContain("produce");
    expect(tracks[0].stopped).toBe(true);
  });

  it("a produce failure retires the producers that already landed", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { stream, tracks } = fakeStream("video", "audio");

    // Video produces (p1); the audio produce is refused.
    const { wire, sent } = fakeWire({
      onProduce: (kind) => (kind === "audio" ? new Error("boom") : undefined),
    });
    const sendTransport = new FakeSendTransport();

    const attempt = startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(sendTransport),
    });

    await expect(attempt).rejects.toMatchObject({ code: "media-failed" });

    // The landed producer is retired server-side, so the next share
    // starts clean instead of answering already-shared forever.
    expect(sent).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "stop-produce",
          producerId: "p1",
        }),
      ]),
    );
    expect(sendTransport.closed).toBe(true);
    expect(tracks.every((track) => track.stopped)).toBe(true);

    error.mockRestore();
  });

  it("hands the profile's constraints to getDisplayMedia", async () => {
    const { stream } = fakeStream("video");
    const getDisplayMedia = vi.fn(() => Promise.resolve(stream));

    // jsdom has no mediaDevices at all — become the browser for a moment.
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getDisplayMedia },
    });

    try {
      const { wire } = fakeWire();
      const transport = new FakeSendTransport();

      await startScreenShare(wire, SHARE_PROFILES["1440p30"], {
        createDevice: () => fakeDevice(transport),
      });

      expect(getDisplayMedia).toHaveBeenCalledWith({
        video: SHARE_PROFILES["1440p30"].capture,
        audio: true,
      });
    } finally {
      delete (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
    }
  });

  it("caps video at the profile's bitrate and leaves audio uncapped", async () => {
    const { stream } = fakeStream("video", "audio");
    const transport = new FakeSendTransport();
    const { wire } = fakeWire();

    await startScreenShare(wire, SHARE_PROFILES["720p60"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(transport),
    });

    const video = transport.produceCalls.find(
      (call) => (call.track as unknown as FakeTrack).kind === "video",
    );
    const audio = transport.produceCalls.find(
      (call) => (call.track as unknown as FakeTrack).kind === "audio",
    );

    expect(video?.encodings).toEqual([
      { maxBitrate: SHARE_PROFILES["720p60"].maxBitrate },
    ]);
    expect(audio?.encodings).toBeUndefined();
  });

  it("a produce failure mid-flow still closes the transport", async () => {
    const { stream } = fakeStream("video", "audio");
    const { wire } = fakeWire({
      onProduce: (kind) =>
        kind === "audio" ? new ShareError("media-failed") : "p1",
    });
    const transport = new FakeSendTransport();

    const attempt = startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(transport),
    });

    await expect(attempt).rejects.toMatchObject({ code: "media-failed" });
    expect(transport.closed).toBe(true);
  });
});

describe("republish (ROOM6: a restart is a fresh join)", () => {
  it("re-publishes the same tracks under a new wire, retires the old one", async () => {
    const { stream, tracks } = fakeStream("video", "audio");
    const firstTransport = new FakeSendTransport();
    const { wire, sent } = fakeWire();
    const devices = [
      fakeDevice(firstTransport),
      fakeDevice(new FakeSendTransport()),
    ];
    let deviceIndex = 0;

    const share = await startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => devices[deviceIndex++]!,
    });

    expect(types(sent)).toEqual([
      "get-router-capabilities",
      "create-transport",
      "connect-transport",
      "produce",
      "produce",
    ]);

    // A second wire — the post-restart session. Same stream, same
    // tracks, brand-new server identity.
    const secondWire = fakeWire();
    await share.republish(secondWire.wire);

    expect(types(secondWire.sent)).toEqual([
      // The old producers' farewell rides the NEW wire (the old
      // server is gone): fire-and-forget, idempotent server-side.
      "stop-produce",
      "stop-produce",
      "get-router-capabilities",
      "create-transport",
      "connect-transport",
      "produce",
      "produce",
    ]);

    // The SAME share id rides the new identity: viewers' tiles key on
    // it, so nothing blinks across the sharer's restart.
    expect(secondWire.sent[3]).toMatchObject({
      type: "create-transport",
      shareId: share.shareId,
    });

    // The capture never died — that is the whole point.
    expect(tracks.map((track) => track.stopped)).toEqual([false, false]);
    expect(firstTransport.closed).toBe(true);

    // A stop afterwards tears down the CURRENT identity's producers
    // (the second publish — stop() knows which is live). Its frames
    // ride the birth wire, which in the app IS the stable
    // session.media both publishes shared.
    share.stop();

    const stopProduces = (log: unknown[]): number =>
      log.filter(
        (message) => (message as { type: string }).type === "stop-produce",
      ).length;

    expect(stopProduces(sent)).toBe(2); // the live (second) producers
    expect(tracks.every((track) => track.stopped)).toBe(true);
  });

  it("a failed republish stops the capture and rejects with the code", async () => {
    const { stream, tracks } = fakeStream("video");
    const { wire } = fakeWire();
    const share = await startScreenShare(wire, SHARE_PROFILES["1080p30"], {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(new FakeSendTransport()),
    });

    const brokenWire: ShareTransport = {
      request: () => Promise.reject(new Error("socket died again")),
      send: () => {},
    };

    await expect(share.republish(brokenWire)).rejects.toMatchObject({
      code: "media-failed",
    });

    // No ghost preview: the capture is dead, and a further
    // republish is a no-op on a stopped share.
    expect(tracks[0]!.stopped).toBe(true);

    await expect(share.republish(wire)).resolves.toBeUndefined();
  });
});

describe("defaultCapture", () => {
  function stubGetDisplayMedia() {
    const calls: Array<Record<string, unknown>> = [];
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getDisplayMedia: (constraints: Record<string, unknown>) => {
          calls.push(constraints);
          // jsdom has no MediaStream; the value is never used here.
          return Promise.resolve({} as MediaStream);
        },
      },
      configurable: true,
      writable: true,
    });
    return calls;
  }

  it("requests screen audio with the video — tab/system audio rides it", () => {
    const calls = stubGetDisplayMedia();

    void defaultCapture(SHARE_PROFILES["1080p30"])();

    expect(calls[0]?.audio).toBe(true);
  });

  it("rejects honestly where getDisplayMedia is missing", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {},
      configurable: true,
      writable: true,
    });

    await expect(
      defaultCapture(SHARE_PROFILES["1080p30"])(),
    ).rejects.toMatchObject({ name: "NotFoundError" });
  });
});
