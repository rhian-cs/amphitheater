import { describe, expect, it, vi } from "vitest";
import { consume } from "../src/media/consume.js";
import type { RoomState } from "../src/media/roomState.js";
import type { RouterResource } from "../src/media/routerResource.js";
import type { MediaPeer, PeerTransport } from "../src/media/types.js";

/**
 * Unit tests for the consume dedupe (close-and-replace) — the
 * mechanics the wire-level mediaSignaling suite can't see (the old
 * consumer's closed state is server-internal). Fakes stand in for the
 * mediasoup surface: consume() only needs canConsume + transport
 * .consume, so no worker is involved.
 *
 * The audit context: transports are capped at one per direction and
 * producers at one per kind, but consumers had no per-producer guard
 * — replaying valid consume frames minted unbounded consumers. The
 * fix mirrors kind-taken: one consumer per producer per peer.
 */

type FakeConsumer = {
  id: string;
  producerId: string;
  closed: boolean;
  close: ReturnType<typeof vi.fn>;
  kind: "video";
  rtpParameters: { cname: string };
};

function fakeConsumer(producerId: string, n: number): FakeConsumer {
  return {
    id: `consumer-${n}`,
    producerId,
    closed: false,
    close: vi.fn(() => {
      /* the real one flips .closed; the map delete is what's tested */
    }),
    kind: "video",
    rtpParameters: { cname: `c${n}` },
  };
}

/** Everything consume() touches on the state/router seam. */
function fakeWorld(opts: { ownerPeerId?: string } = {}) {
  let consumerCount = 0;
  const minted: FakeConsumer[] = [];

  const recvTransport = {
    consume: vi.fn(async ({ producerId }: { producerId: string }) => {
      const consumer = fakeConsumer(producerId, ++consumerCount);

      minted.push(consumer);

      return consumer;
    }),
  };

  const peer: MediaPeer = {
    transports: new Map([
      [
        "recv-1",
        { transport: recvTransport, direction: "recv" } as unknown as PeerTransport,
      ],
    ]),
    producers: new Map(),
    consumers: new Map(),
  };

  const state = {
    getPeer: () => peer,
    findProducer: (_roomId: string, _producerId: string) => ({
      ownerPeerId: opts.ownerPeerId ?? "other-peer",
      producer: {},
    }),
  } as unknown as RoomState;

  const router = {
    ensureRouter: async () => ({
      canConsume: () => true,
    }),
  } as unknown as RouterResource;

  return { peer, recvTransport, minted, state, router };
}

const CALL = {
  roomId: "r",
  peerId: "viewer",
  transportId: "recv-1",
  producerId: "p1",
  rtpCapabilities: {},
} as const;

describe("consume dedupe (one consumer per producer per peer)", () => {
  it("re-consuming the same producer closes and replaces the old consumer", async () => {
    const world = fakeWorld();

    const first = await consume(
      world.state,
      world.router,
      CALL.roomId,
      CALL.peerId,
      CALL.transportId,
      CALL.producerId,
      CALL.rtpCapabilities,
    );
    const second = await consume(
      world.state,
      world.router,
      CALL.roomId,
      CALL.peerId,
      CALL.transportId,
      CALL.producerId,
      CALL.rtpCapabilities,
    );

    expect(first.ok && second.ok).toBe(true);
    expect(second.ok && second.consumerId).not.toBe(
      first.ok ? first.consumerId : "",
    );
    // Exactly one live entry in the map, keyed by the NEW consumer.
    expect([...world.peer.consumers.keys()]).toEqual([
      second.ok ? second.consumerId : "",
    ]);
    // The stale one was closed and never stored.
    expect(world.minted[0]?.close).toHaveBeenCalledOnce();
    expect(world.recvTransport.consume).toHaveBeenCalledTimes(2);
  });

  it("leaves other producers' consumers alone", async () => {
    const world = fakeWorld();

    await consume(
      world.state,
      world.router,
      CALL.roomId,
      CALL.peerId,
      CALL.transportId,
      "p1",
      CALL.rtpCapabilities,
    );
    await consume(
      world.state,
      world.router,
      CALL.roomId,
      CALL.peerId,
      CALL.transportId,
      "p2",
      CALL.rtpCapabilities,
    );
    // Dedupe churn: replace p1 only.
    await consume(
      world.state,
      world.router,
      CALL.roomId,
      CALL.peerId,
      CALL.transportId,
      "p1",
      CALL.rtpCapabilities,
    );

    expect(world.peer.consumers.size).toBe(2);
    expect(world.minted.find((c) => c.producerId === "p2")?.close).not.toHaveBeenCalled();
    expect(world.minted.find((c) => c.producerId === "p1")?.close).toHaveBeenCalledOnce();
  });

  it("skips stale (already-closed) entries instead of matching them", async () => {
    const world = fakeWorld();

    const first = await consume(
      world.state,
      world.router,
      CALL.roomId,
      CALL.peerId,
      CALL.transportId,
      CALL.producerId,
      CALL.rtpCapabilities,
    );
    if (!first.ok) throw new Error("first consume failed");

    // Simulate a closed-but-not-deleted entry (mediasoup-side close
    // without our cascade running yet).
    const stale = world.peer.consumers.get(first.consumerId) as unknown as FakeConsumer;
    stale.closed = true;

    const third = await consume(
      world.state,
      world.router,
      CALL.roomId,
      CALL.peerId,
      CALL.transportId,
      CALL.producerId,
      CALL.rtpCapabilities,
    );

    // No replace fired (nothing closed), the new consumer is stored,
    // and the stale entry survives for its owning cleanup path.
    expect(stale.close).not.toHaveBeenCalled();
    expect(third.ok && third.consumerId).not.toBe(first.consumerId);
    expect(world.peer.consumers.has(first.consumerId)).toBe(true);
  });
});
