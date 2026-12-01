import { describe, expect, it, vi } from "vitest";
import { produce, stopProduce } from "../src/media/produce.js";
import type { RoomState } from "../src/media/roomState.js";
import type {
  MediaPeer,
  PeerProducer,
  PeerTransport,
} from "../src/media/types.js";

/**
 * Unit tests for the per-share produce rules (v7) — the mechanics the
 * wire-level mediaSignaling suite can only infer: kind uniqueness is
 * scoped to ONE share, and the last producer of a share retires THAT
 * share's transport while a sibling stream keeps its own. Fakes stand
 * in for the mediasoup surface: produce() only needs transport.produce
 * and producer.close, so no worker is involved.
 */

/** A send transport whose produce() mints one fake producer per call. */
function sendEntry(id: string, shareId: string) {
  const close = vi.fn();
  const produce = vi.fn(async () => ({ id: `p-${id}`, close: vi.fn() }));
  const entry = {
    transport: { id, close, produce },
    direction: "send",
    shareId,
  };

  return { entry: entry as unknown as PeerTransport, close, produce };
}

function live(
  peer: MediaPeer,
  producerId: string,
  shareId: string,
  kind: "video" | "audio" = "video",
): void {
  const entry = {
    producer: { id: producerId, kind, close: vi.fn() },
    shareId,
  };

  peer.producers.set(producerId, entry as unknown as PeerProducer);
}

/** A sharer with two send transports, one per stream. */
function fakeWorld() {
  const a = sendEntry("t-a", "s-a");
  const b = sendEntry("t-b", "s-b");

  const peer: MediaPeer = {
    transports: new Map([
      ["t-a", a.entry],
      ["t-b", b.entry],
    ]),
    producers: new Map(),
    consumers: new Map(),
  };

  const state = {
    getPeer: () => peer,
    closeConsumersOf: vi.fn(),
  } as unknown as RoomState;

  return { peer, a, b, state };
}

const CALL = { roomId: "r", peerId: "sharer" } as const;

describe("produce (one track per kind per share)", () => {
  it("refuses a second track of a kind for the SAME share — before mediasoup is asked", async () => {
    const { peer, a, state } = fakeWorld();

    live(peer, "a-video", "s-a");
    live(peer, "a-audio", "s-a", "audio");

    const outcome = await produce(
      state,
      CALL.roomId,
      CALL.peerId,
      "t-a",
      "video",
      {},
    );

    expect(outcome).toEqual({ ok: false, reason: "kind-taken" });
    expect(a.produce).not.toHaveBeenCalled();
  });

  it("lets a sibling share have its own track of that kind, under its own id", async () => {
    const { peer, b, state } = fakeWorld();

    live(peer, "a-video", "s-a");

    const outcome = await produce(
      state,
      CALL.roomId,
      CALL.peerId,
      "t-b",
      "video",
      {},
      60,
    );

    expect(outcome).toEqual({ ok: true, producerId: "p-t-b", shareId: "s-b" });
    expect(b.produce).toHaveBeenCalledTimes(1);

    // The producer inherits the transport's share — that is what the
    // fan-out and the snapshot read.
    expect(peer.producers.get("p-t-b")).toMatchObject({
      shareId: "s-b",
      targetFps: 60,
    });
  });
});

describe("stopProduce (a share's transport goes with its last producer)", () => {
  it("retires the share's transport only once its LAST producer is gone", () => {
    const { peer, a, state } = fakeWorld();

    live(peer, "a-video", "s-a");
    live(peer, "a-audio", "s-a", "audio");
    live(peer, "b-video", "s-b");

    const first = stopProduce(state, CALL.roomId, CALL.peerId, "a-video");

    // The id rides back for the caller's log line.
    expect(first).toEqual({
      teardown: { closedProducers: ["a-video"], closedConsumers: [] },
      shareId: "s-a",
    });
    expect(a.close).not.toHaveBeenCalled();
    expect(peer.transports.has("t-a")).toBe(true);

    stopProduce(state, CALL.roomId, CALL.peerId, "a-audio");

    expect(a.close).toHaveBeenCalledTimes(1);
    expect(peer.transports.has("t-a")).toBe(false);
  });

  it("leaves a sibling stream's transport and producers alone", () => {
    const { peer, b, state } = fakeWorld();

    live(peer, "a-video", "s-a");
    live(peer, "b-video", "s-b");

    stopProduce(state, CALL.roomId, CALL.peerId, "a-video");

    expect(b.close).not.toHaveBeenCalled();
    expect(peer.transports.has("t-b")).toBe(true);
    expect(peer.producers.has("b-video")).toBe(true);
  });

  it("is null for a producer the peer no longer holds (idempotent double-stop)", () => {
    const { peer, a, state } = fakeWorld();

    live(peer, "a-video", "s-a");

    expect(
      stopProduce(state, CALL.roomId, CALL.peerId, "never-existed"),
    ).toBeNull();

    stopProduce(state, CALL.roomId, CALL.peerId, "a-video");

    expect(stopProduce(state, CALL.roomId, CALL.peerId, "a-video")).toBeNull();
    expect(a.close).toHaveBeenCalledTimes(1); // and only the one retirement
  });
});
