// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import type { MediaClientMessage, MediaRequestMessage } from "../roomSocket";
import type { ServerMessage } from "@amphi/shared/protocol";
import {
  createWatcher,
  type RecvDeviceLike,
  type RecvTransportLike,
  type WatchTransport,
} from "./watchClient";

/**
 * Fakes mirroring the mediasoup-client contract watchClient relies on:
 * transport.consume() emits "connect" once (first consumer wires DTLS),
 * then resolves a consumer whose track the tile plays.
 */

class FakeTrack {
  stopped = false;
  readonly kind: string;

  constructor(kind: string) {
    this.kind = kind;
  }

  stop(): void {
    this.stopped = true;
  }
}

class FakeConsumer {
  closed = false;
  readonly id: string;
  readonly producerId: string;
  readonly kind: "audio" | "video";
  readonly track: FakeTrack;
  /** Distinguishable per consumer so readStats tests can tell them apart. */
  readonly stats: { consumerId: string };

  constructor(id: string, producerId: string, kind: "audio" | "video") {
    this.id = id;
    this.producerId = producerId;
    this.kind = kind;
    this.track = new FakeTrack(kind);
    this.stats = { consumerId: id };
  }

  getStats(): Promise<RTCStatsReport> {
    return Promise.resolve(this.stats as unknown as RTCStatsReport);
  }

  close(): void {
    this.closed = true;
  }
}

type ConnectListener = (
  args: { dtlsParameters: object },
  callback: () => void,
  errback: (error: Error) => void,
) => void;

class FakeRecvTransport {
  private connectListener: ConnectListener | null = null;
  private connected = false;

  closed = false;
  consumes: {
    id: string;
    producerId: string;
    kind: "audio" | "video";
    rtpParameters: object;
  }[] = [];

  on(_event: "connect", listener: ConnectListener): void {
    this.connectListener = listener;
  }

  async consume(options: {
    id: string;
    producerId: string;
    kind: "audio" | "video";
    rtpParameters: object;
  }): Promise<FakeConsumer> {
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

    this.consumes.push(options);

    return new FakeConsumer(options.id, options.producerId, options.kind);
  }

  close(): void {
    this.closed = true;
  }
}

/**
 * Auto-answering wire: every request gets its protocol reply in order,
 * mirroring what a real server does. Consume replies carry the
 * PRODUCER's kind — the request doesn't (and can't) include it, which
 * is exactly the server's contract. `failConsume` scripts the one
 * race this side must survive.
 */
function fakeWire(
  producerKind: (producerId: string) => "audio" | "video" = () => "video",
  failConsume = false,
  /** One-shot: the FIRST create-transport rejects, later ones succeed. */
  failFirstCreate = false,
): {
  transport: WatchTransport;
  sent: MediaClientMessage[];
} {
  const sent: MediaClientMessage[] = [];
  let consumerNo = 0;
  let createNo = 0;

  const transport: WatchTransport = {
    request: async (message: MediaRequestMessage): Promise<ServerMessage> => {
      sent.push(message);

      switch (message.type) {
        case "get-router-capabilities":
          return {
            type: "router-capabilities",
            rtpCapabilities: { caps: true },
          };
        case "create-transport": {
          createNo += 1;

          if (failFirstCreate && createNo === 1) throw "media-failed";

          return {
            type: "transport-created",
            direction: message.direction,
            transportId: "t1",
            iceParameters: {},
            iceCandidates: [],
            dtlsParameters: {},
          };
        }
        case "connect-transport":
          return {
            type: "transport-connected",
            transportId: message.transportId,
          };
        case "consume":
          if (failConsume) throw "unknown-producer";

          consumerNo += 1;

          return {
            type: "consumed",
            consumerId: `c${consumerNo}`,
            producerId: message.producerId,
            kind: producerKind(message.producerId),
            rtpParameters: {},
          };
        default:
          throw new Error("unscripted request");
      }
    },
    send: (message) => {
      sent.push(message);
    },
  };

  return { transport, sent };
}

function fakeDevice(recvs: FakeRecvTransport[]): RecvDeviceLike {
  return {
    async load() {},
    rtpCapabilities: { caps: true },
    // A fresh transport per create, like the real library.
    createRecvTransport: () => {
      const recv = new FakeRecvTransport();
      recvs.push(recv);

      return recv as unknown as RecvTransportLike;
    },
  };
}

/** The fake server's answer per producer: p2/p4 are the audio tracks
 * of streams s1/s2, everything else video. */
const kindOf = (producerId: string): "audio" | "video" =>
  producerId === "p2" || producerId === "p4" ? "audio" : "video";

function makeWatcher(failConsume = false): {
  watcher: ReturnType<typeof createWatcher>;
  sent: MediaClientMessage[];
  recvs: FakeRecvTransport[];
} {
  const { transport, sent } = fakeWire(kindOf, failConsume);
  const recvs: FakeRecvTransport[] = [];

  return {
    watcher: createWatcher(transport, {
      createDevice: () => fakeDevice(recvs),
    }),
    sent,
    recvs,
  };
}

/** A watcher whose consume of `p2` (s1's audio) waits on a gate the
 * test settles — the room socket's one-outstanding queue made visible,
 * so the video consumer lands while the audio handshake is still out. */
function watcherWithGatedAudio(): {
  watcher: ReturnType<typeof createWatcher>;
  settleAudio: (outcome: "land" | "fail") => void;
} {
  let settle!: (outcome: "land" | "fail") => void;
  const gate = new Promise<"land" | "fail">((resolve) => {
    settle = resolve;
  });
  const { transport } = fakeWire(kindOf);
  const recvs: FakeRecvTransport[] = [];

  return {
    watcher: createWatcher(
      {
        request: async (message) => {
          if (message.type === "consume" && message.producerId === "p2") {
            if ((await gate) === "fail") throw "unknown-producer";
          }

          return transport.request(message);
        },
        send: transport.send,
      },
      { createDevice: () => fakeDevice(recvs) },
    ),
    settleAudio: settle,
  };
}

const VIDEO = {
  peerId: "bbbb",
  shareId: "s1",
  producerId: "p1",
  kind: "video",
} as const;
const AUDIO = {
  peerId: "bbbb",
  shareId: "s1",
  producerId: "p2",
  kind: "audio",
} as const;
/** A SECOND stream from the same sharer (v7) — p3 video + p4 audio. */
const VIDEO2 = {
  peerId: "bbbb",
  shareId: "s2",
  producerId: "p3",
  kind: "video",
} as const;
const AUDIO2 = {
  peerId: "bbbb",
  shareId: "s2",
  producerId: "p4",
  kind: "audio",
} as const;

describe("createWatcher", () => {
  it("consumes a sharer's video and audio into one share", async () => {
    const { watcher, sent } = makeWatcher();

    await watcher.watch(VIDEO);
    await watcher.watch(AUDIO);

    expect(watcher.shares).toHaveLength(1);
    expect(watcher.shares[0]).toMatchObject({ peerId: "bbbb", shareId: "s1" });
    expect(watcher.shares[0]!.video).toBeInstanceOf(FakeTrack);
    expect(watcher.shares[0]!.video?.kind).toBe("video");
    expect(watcher.shares[0]!.audio?.kind).toBe("audio");

    // One bootstrap, one transport, connect fired by the first consume.
    expect(sent.map((frame) => frame.type)).toEqual([
      "get-router-capabilities",
      "create-transport",
      "consume",
      "connect-transport",
      "consume",
    ]);
  });

  it("exposes both kinds' consumer stats through the share", async () => {
    const { watcher } = makeWatcher();

    await watcher.watch(VIDEO);
    await watcher.watch(AUDIO);

    const reports = await watcher.shares[0]!.readStats!();

    expect(reports.video).toMatchObject({ consumerId: "c1" });
    expect(reports.audio).toMatchObject({ consumerId: "c2" });
  });

  it("carries the sharer's declared fps target onto the share", async () => {
    const { watcher } = makeWatcher();

    await watcher.watch({ ...VIDEO, targetFps: 60 });
    await watcher.watch(AUDIO);

    expect(watcher.shares[0]!.targetFps).toBe(60);
  });

  it("is idempotent per producer — a snapshot and its live event watch once", async () => {
    const { watcher, sent } = makeWatcher();

    await watcher.watch(VIDEO);
    await watcher.watch(VIDEO);

    expect(sent.filter((frame) => frame.type === "consume")).toHaveLength(1);
  });

  it("keeps peers in separate shares", async () => {
    const { watcher } = makeWatcher();

    await watcher.watch(VIDEO);
    await watcher.watch({
      peerId: "cccc",
      shareId: "s3",
      producerId: "p3",
      kind: "video",
    });

    expect(watcher.shares.map((share) => [share.peerId, share.shareId])).toEqual([
      ["bbbb", "s1"],
      ["cccc", "s3"],
    ]);
  });

describe("createWatcher (v7: several streams from one sharer)", () => {
  it("two streams from one sharer are two tiles, each with its own tracks", async () => {
    const { watcher } = makeWatcher();

    await watcher.watch(VIDEO);
    await watcher.watch(AUDIO);
    await watcher.watch(VIDEO2);
    await watcher.watch(AUDIO2);

    expect(watcher.shares.map((share) => share.shareId)).toEqual(["s1", "s2"]);
    expect(watcher.shares.every((share) => share.peerId === "bbbb")).toBe(true);

    for (const share of watcher.shares) {
      expect(share.video?.kind).toBe("video");
      expect(share.audio?.kind).toBe("audio");
    }
  });

  it("a video without audio is its own tile", async () => {
    const { watcher } = makeWatcher();

    await watcher.watch(VIDEO);
    await watcher.watch(VIDEO2);

    expect(watcher.shares.map((share) => share.shareId)).toEqual(["s1", "s2"]);
    expect(watcher.shares[0]!.audio).toBeUndefined();
    expect(watcher.shares[1]!.audio).toBeUndefined();
  });

  it("reports a share's audio as pending from its announcement until its track lands (TA2)", async () => {
    const { watcher, settleAudio } = watcherWithGatedAudio();

    // Both producers announced at once (a welcome snapshot). Nothing
    // has landed: no tile — a pending stream is not a share yet.
    const watchingAudio = watcher.watch(AUDIO);

    expect([...watcher.watched]).toEqual(["p2"]);
    expect(watcher.shares).toEqual([]);

    // The video consumer lands while the audio handshake is still out.
    await watcher.watch(VIDEO);

    expect(watcher.shares).toHaveLength(1);
    expect(watcher.shares[0]!.video?.kind).toBe("video");
    expect(watcher.shares[0]!.audio).toBeUndefined();
    expect(watcher.shares[0]!.isAudioPending).toBe(true);

    settleAudio("land");
    await watchingAudio;

    expect(watcher.shares).toHaveLength(1);
    expect(watcher.shares[0]!.audio?.kind).toBe("audio");
    expect(watcher.shares[0]!.isAudioPending).toBeUndefined();
  });

  it("drops the pending flag when the audio consume fails — the tile stays, the pair goes", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { watcher, settleAudio } = watcherWithGatedAudio();

    const watchingAudio = watcher.watch(AUDIO);
    await watcher.watch(VIDEO);

    expect(watcher.shares[0]!.isAudioPending).toBe(true);

    settleAudio("fail");
    await watchingAudio;

    expect(watcher.shares).toHaveLength(1);
    expect(watcher.shares[0]!.video?.kind).toBe("video");
    expect(watcher.shares[0]!.audio).toBeUndefined();
    expect(watcher.shares[0]!.isAudioPending).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();

    warn.mockRestore();
  });

  it("a tile's stats read only that stream's consumers", async () => {
    const { watcher } = makeWatcher();

    await watcher.watch(VIDEO);
    await watcher.watch(AUDIO);
    await watcher.watch(VIDEO2);
    await watcher.watch(AUDIO2);

    // Consumers land c1..c4 in watch order; the grouping must not let
    // one stream's closure reach across into its sibling's.
    expect(await watcher.shares[0]!.readStats!()).toMatchObject({
      video: { consumerId: "c1" },
      audio: { consumerId: "c2" },
    });
    expect(await watcher.shares[1]!.readStats!()).toMatchObject({
      video: { consumerId: "c3" },
      audio: { consumerId: "c4" },
    });
  });

  it("unwatching one stream leaves the sharer's other tile standing", async () => {
    const { watcher, sent } = makeWatcher();

    await watcher.watch(VIDEO);
    await watcher.watch(AUDIO);
    await watcher.watch(VIDEO2);
    await watcher.watch(AUDIO2);

    // Stream s1 ends: both its producers close, s2's stay.
    watcher.unwatch("p1");
    watcher.unwatch("p2");

    expect(watcher.shares.map((share) => share.shareId)).toEqual(["s2"]);
    // s2's tracks are the fakes' — and alive.
    const [survivor] = watcher.shares;
    expect((survivor!.video as unknown as FakeTrack).stopped).toBe(false);
    expect((survivor!.audio as unknown as FakeTrack).stopped).toBe(false);

    const stopped = sent.flatMap((frame) =>
      frame.type === "stop-consume" ? [frame.consumerId] : [],
    );
    expect(stopped).toEqual(["c1", "c2"]);
  });
});

  it("unwatch stops the consumer and drops the share", async () => {
    const { watcher, sent } = makeWatcher();

    await watcher.watch(VIDEO);

    watcher.unwatch("p1");

    expect(sent.find((frame) => frame.type === "stop-consume")).toMatchObject({
      consumerId: "c1",
    });
    expect(watcher.shares).toEqual([]);
  });

  it("survives a consume race: the failed producer never becomes a tile", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { watcher } = makeWatcher(true);

    await watcher.watch(VIDEO);

    expect(watcher.shares).toEqual([]);
    expect([...watcher.watched]).toEqual([]);
    expect(warn).toHaveBeenCalledOnce();

    warn.mockRestore();
  });

  it("unwatch during a handshake closes the late consumer quietly", async () => {
    const { watcher, recvs } = makeWatcher();

    const watching = watcher.watch(VIDEO);

    watcher.unwatch("p1");
    await watching;

    expect(recvs[0]!.consumes).toHaveLength(1); // the consume did happen
    expect(watcher.shares).toEqual([]); // but it never became a tile
  });

  it("close tears everything down and the watcher stays reusable", async () => {
    const { watcher, recvs } = makeWatcher();

    await watcher.watch(VIDEO);

    watcher.close();

    expect(recvs[0]!.closed).toBe(true);
    expect(watcher.shares).toEqual([]);

    // Reusable: a fresh watch rebuilds device + transport from scratch.
    await watcher.watch(AUDIO);
    expect(recvs).toHaveLength(2); // a brand-new recv transport
    expect(watcher.shares).toHaveLength(1);
  });

  it("a failed transport setup is retryable — the next watch rebuilds it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { transport, sent } = fakeWire(undefined, false, true);
    const recvs: FakeRecvTransport[] = [];

    const watcher = createWatcher(transport, {
      createDevice: () => fakeDevice(recvs),
    });

    await watcher.watch(VIDEO);

    expect(watcher.shares).toEqual([]); // the failed watch never tiles

    await watcher.watch(VIDEO);

    expect(watcher.shares).toHaveLength(1); // ...but the next one can
    expect(recvs).toHaveLength(1); // exactly one real transport built
    expect(
      sent.filter((frame) => frame.type === "create-transport"),
    ).toHaveLength(2); // the retry asked again

    warn.mockRestore();
  });

  it("notifies subscribers and keeps the snapshot stable between changes", async () => {
    const { watcher } = makeWatcher();
    const listener = vi.fn();
    const before = watcher.shares;

    watcher.subscribe(listener);
    await watcher.watch(VIDEO);

    expect(listener).toHaveBeenCalled();
    expect(watcher.shares).not.toBe(before); // a new reference per change
  });
});
