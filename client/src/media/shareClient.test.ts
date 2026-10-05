// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "@amphi/shared/protocol";
import {
  startScreenShare,
  ShareError,
  type DeviceLike,
  type ShareTransport,
} from "./shareClient";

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
  }): Promise<{ id: string; close(): void }> {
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
function fakeWire(opts?: { onProduce?: (kind: string) => string | Error }) {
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

function startedShare(
  stream: MediaStream,
  transport: FakeSendTransport = new FakeSendTransport(),
) {
  const { wire, sent } = fakeWire();

  return {
    sent,
    transport,
    attempt: startScreenShare(wire, {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(transport),
    }),
  };
}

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
    expect(share.stream).toBe(stream);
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

    const attempt = startScreenShare(wire, {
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

    const attempt = startScreenShare(wire, {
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

    const attempt = startScreenShare(wire, {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(new FakeSendTransport()),
    });

    await expect(attempt).rejects.toMatchObject({ code: "already-shared" });
    expect(types(sent)).not.toContain("produce");
    expect(tracks[0].stopped).toBe(true);
  });

  it("a produce failure mid-flow still closes the transport", async () => {
    const { stream } = fakeStream("video", "audio");
    const { wire } = fakeWire({
      onProduce: (kind) =>
        kind === "audio" ? new ShareError("media-failed") : "p1",
    });
    const transport = new FakeSendTransport();

    const attempt = startScreenShare(wire, {
      capture: () => Promise.resolve(stream),
      createDevice: () => fakeDevice(transport),
    });

    await expect(attempt).rejects.toMatchObject({ code: "media-failed" });
    expect(transport.closed).toBe(true);
  });
});
