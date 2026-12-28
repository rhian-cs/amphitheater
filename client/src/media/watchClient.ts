import { Device } from "mediasoup-client";
import type {
  MediaKind,
  PeerId,
  ProducerView,
  ServerMessage,
} from "@amphi/shared/protocol";
import type { ShareStatsReport } from "./streamStats";
import type { MediaClientMessage, MediaRequestMessage } from "../roomSocket";

/**
 * Watch-side media orchestration (task 4c): producers in, mediasoup-client
 * Device + one recv transport + one consumer per producer, tracks out.
 * Grouped by stream so the UI renders one tile per share: a sharer's
 * video and audio of one stream are one tile, and (v7) two of their
 * streams are two. All requests go
 * through the room socket's queued mediaRequest — the one-outstanding
 * contract holds even while this peer is itself sharing.
 */

/** The mediasoup-client surface this module touches — fakes implement it in tests. */
export type ConsumerLike = {
  id: string;
  producerId: string;
  kind: MediaKind;
  track: MediaStreamTrack;
  /** Raw WebRTC stats for this consumer's receiver. */
  getStats(): Promise<RTCStatsReport>;
  close(): void;
};

export type RecvTransportLike = {
  on(
    event: "connect",
    listener: (
      args: { dtlsParameters: object },
      callback: () => void,
      errback: (error: Error) => void,
    ) => void,
  ): void;
  consume(options: {
    id: string;
    producerId: string;
    kind: MediaKind;
    rtpParameters: object;
  }): Promise<ConsumerLike>;
  close(): void;
};

export type RecvDeviceLike = {
  load(options: { routerRtpCapabilities: object }): Promise<void>;
  /** Set once load() resolved — this is what the server's consume call needs. */
  rtpCapabilities: object;
  createRecvTransport(options: {
    id: string;
    iceParameters: object;
    iceCandidates: object[];
    dtlsParameters: object;
  }): RecvTransportLike;
};

/** How the watch flow talks to the room socket (same shape the share side uses). */
export type WatchTransport = {
  request: (message: MediaRequestMessage) => Promise<ServerMessage>;
  send: (message: MediaClientMessage) => void;
};

/** One stream's tracks as the UI sees them: a tile per share, not per
 * track — and since v7 not per sharer either. */
export type WatchedShare = {
  peerId: PeerId;
  /** The stream this tile renders (v7): the sharer's own id for it,
   * minted at start and kept across a republish. Unique per sharer —
   * two of a sharer's streams are two tiles under the same name. */
  shareId: string;
  video?: MediaStreamTrack;
  audio?: MediaStreamTrack;
  /** An audio producer for this stream is announced but its consumer
   * hasn't landed yet (TA2) — the sound is on its way, so the tile
   * shows the audio pair before the track arrives rather than popping
   * it in after the picture. Absent once the track lands, and when
   * the consume fails and the entry goes. */
  isAudioPending?: true;
  /** The sharer's declared fps target (video shares) — the stats
   * panel's "current / target"; absent when the sharer sent none. */
  targetFps?: number;
  /** Reads both kinds' raw stats in one call (the tile's stats panel);
   * absent only where the UI hand-rolls a share for tests. */
  readStats?: () => Promise<ShareStatsReport>;
};

type Entry = {
  peerId: PeerId;
  shareId: string;
  kind: MediaKind;
  targetFps?: number;
  consumer?: ConsumerLike;
};

/** The group's landed consumer for one kind, if its handshake landed.
 * Pending entries share the group, so the kind alone is not enough. */
function consumerOf(group: Entry[], kind: MediaKind): ConsumerLike | undefined {
  return group.find((entry) => entry.kind === kind && entry.consumer)?.consumer;
}

/** The group's audio is announced but not landing yet. */
function audioIsPending(group: Entry[]): boolean {
  return group.some((entry) => entry.kind === "audio" && !entry.consumer);
}

/** Reads both kinds' raw stats in one call — the tile panel's source.
 * Consumers are captured at emit time: a re-consume swap emits fresh
 * shares, so this closure never mixes a dead consumer's successor
 * into an old group (or vice versa). */
function readStatsOf(group: Entry[]): () => Promise<ShareStatsReport> {
  const video = consumerOf(group, "video");
  const audio = consumerOf(group, "audio");

  return async () => ({
    video: await video?.getStats(),
    audio: await audio?.getStats(),
  });
}

export type Watcher = {
  /** Starts receiving one producer; idempotent per producer id. Never throws — a failed watch just doesn't become a tile. */
  watch(producer: ProducerView): Promise<void>;
  /** Stops receiving one producer (its share ended or left the room state). */
  unwatch(producerId: string): void;
  /** Producer ids claimed, including handshakes still in flight. */
  readonly watched: ReadonlySet<string>;
  /** Tears everything down; the watcher resets to fresh and stays usable. */
  close(): void;
  /** Stable snapshot — the same array reference until the next change. */
  readonly shares: readonly WatchedShare[];
  subscribe(listener: () => void): () => void;
};

export function createWatcher(
  transport: WatchTransport,
  deps: { createDevice?: () => RecvDeviceLike } = {},
): Watcher {
  const createDevice: () => RecvDeviceLike =
    deps.createDevice ?? (() => new Device() as unknown as RecvDeviceLike);

  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();

  let shares: WatchedShare[] = [];
  // Device and recv transport are shared by every consumer and built on
  // first use — a watcher in a room with no shares costs nothing.
  let devicePromise: Promise<RecvDeviceLike> | undefined;
  let transportPromise:
    Promise<{ recv: RecvTransportLike; id: string }> | undefined;
  // The live transport, so close() can tear down the real thing too.
  let currentRecv: RecvTransportLike | undefined;

  function ensureDevice(): Promise<RecvDeviceLike> {
    devicePromise ??= (async () => {
      const capsReply = await transport.request({
        type: "get-router-capabilities",
      });
      if (capsReply.type !== "router-capabilities")
        throw new Error("unexpected reply");

      const device = createDevice();
      await device.load({ routerRtpCapabilities: capsReply.rtpCapabilities });

      return device;
    })().catch((err: unknown) => {
      // A failed load must not poison the watcher for the rest of
      // the connection — forget it so the next watch retries.
      devicePromise = undefined;
      throw err;
    });

    return devicePromise;
  }

  function ensureRecvTransport(): Promise<{
    recv: RecvTransportLike;
    id: string;
  }> {
    transportPromise ??= (async () => {
      const device = await ensureDevice();

      const created = await transport.request({
        type: "create-transport",
        direction: "recv",
      });
      if (created.type !== "transport-created")
        throw new Error("unexpected reply");

      const recv = device.createRecvTransport({
        id: created.transportId,
        iceParameters: created.iceParameters,
        iceCandidates: created.iceCandidates,
        dtlsParameters: created.dtlsParameters,
      });

      // mediasoup-client fires this during the first consume(); the
      // awaited request inside keeps the one-outstanding contract.
      recv.on("connect", ({ dtlsParameters }, callback, errback) => {
        transport
          .request({
            type: "connect-transport",
            transportId: created.transportId,
            dtlsParameters,
          })
          .then(() => callback())
          .catch((err: unknown) => errback(toError(err)));
      });

      return { recv, id: created.transportId };
    })().catch((err: unknown) => {
      // Same as the device: a failed setup is retryable, not cached
      // failure — the next watch rebuilds the transport (the server
      // replaces whatever empty one the dead attempt left behind).
      transportPromise = undefined;
      throw err;
    });

    // Keep the live transport so close() can tear down the real thing.
    // The rejection side stays quiet: the failing watch() reports it.
    void transportPromise.then(
      ({ recv }) => {
        currentRecv = recv;
      },
      () => {},
    );

    return transportPromise;
  }

  function emit(): void {
    // Group by stream: a share's video and audio become one tile, and
    // (v7) two shares from one sharer stay two tiles — the pair
    // (sharer, shareId) is a tile's identity, neither half alone. The
    // nested map keeps a sharer's tiles adjacent, in arrival order.
    // Claimed-but-unlanded entries join their group (TA2): a tile still
    // needs a landed consumer to appear, but its pending audio is
    // reported, so the pair shows with the tile instead of after it.
    const byPeer = new Map<PeerId, Map<string, Entry[]>>();

    for (const entry of entries.values()) {
      const byShare = byPeer.get(entry.peerId) ?? new Map();
      const group = byShare.get(entry.shareId) ?? [];
      group.push(entry);
      byShare.set(entry.shareId, group);
      byPeer.set(entry.peerId, byShare);
    }

    shares = [];

    for (const [peerId, byShare] of byPeer) {
      for (const [shareId, group] of byShare) {
        if (!group.some((entry) => entry.consumer)) continue;

        shares.push({
          peerId,
          shareId,
          video: consumerOf(group, "video")?.track,
          audio: consumerOf(group, "audio")?.track,
          ...(audioIsPending(group) ? { isAudioPending: true } : {}),
          targetFps: group.find((entry) => entry.kind === "video")?.targetFps,
          readStats: readStatsOf(group),
        });
      }
    }

    for (const listener of listeners) listener();
  }

  async function watch(producer: ProducerView): Promise<void> {
    // Claim synchronously: a second watch for the same producer (snapshot
    // plus live event racing) must not send a second consume.
    if (entries.has(producer.producerId)) return;
    entries.set(producer.producerId, {
      peerId: producer.peerId,
      shareId: producer.shareId,
      kind: producer.kind,
      targetFps: producer.targetFps,
    });

    try {
      const device = await ensureDevice();
      const { recv, id: transportId } = await ensureRecvTransport();

      const reply = await transport.request({
        type: "consume",
        transportId,
        producerId: producer.producerId,
        rtpCapabilities: device.rtpCapabilities,
      });
      if (reply.type !== "consumed") throw new Error("unexpected reply");

      const consumer = await recv.consume({
        id: reply.consumerId,
        producerId: producer.producerId,
        kind: reply.kind,
        rtpParameters: reply.rtpParameters,
      });

      // The producer may have closed while we handshook — undo quietly.
      if (!entries.has(producer.producerId)) {
        consumer.close();
        consumer.track.stop();

        return;
      }

      entries.get(producer.producerId)!.consumer = consumer;
      emit();
    } catch (err) {
      // Races are normal life (share stopped mid-consume); the tile just
      // never appears. Anything else is still non-fatal for the others.
      // Emit, because the entry may already be on the record as pending
      // audio (TA2) — the pair has to leave with it.
      entries.delete(producer.producerId);
      emit();
      console.warn("watch failed", err);
    }
  }

  function unwatch(producerId: string): void {
    const entry = entries.get(producerId);

    if (!entry) return;

    entries.delete(producerId);

    if (entry.consumer) {
      // Tell the server even though its own teardown usually got there
      // first — stop-consume is silent-either-way by contract.
      transport.send({ type: "stop-consume", consumerId: entry.consumer.id });
      entry.consumer.close();
      entry.consumer.track.stop();
    }

    emit();
  }

  function close(): void {
    for (const entry of entries.values()) {
      entry.consumer?.close();
      entry.consumer?.track.stop();
    }

    currentRecv?.close();
    currentRecv = undefined;
    entries.clear();
    devicePromise = undefined;
    transportPromise = undefined;
    emit();
  }

  return {
    watch,
    unwatch,
    // A snapshot of keys: callers diff this against room state without
    // seeing (or mutating) the entry map behind it.
    get watched(): ReadonlySet<string> {
      return new Set(entries.keys());
    },
    close,
    get shares(): readonly WatchedShare[] {
      return shares;
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
  };
}

function toError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}
