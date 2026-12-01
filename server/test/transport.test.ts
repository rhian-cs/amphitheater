import { describe, expect, it, vi } from "vitest";
import { createTransport } from "../src/media/transport.js";
import type { RoomState } from "../src/media/roomState.js";
import type { RouterResource } from "../src/media/routerResource.js";
import type {
  MediaPeer,
  PeerProducer,
  PeerTransport,
  TransportCreated,
} from "../src/media/types.js";

/**
 * Unit tests for the v7 transport rules the wire-level suite can't
 * see into: a send transport is created FOR a share (one per share,
 * capped per peer), every EMPTY send transport is swept on the way
 * in, and the recv rules are unchanged. Fakes stand in for the
 * mediasoup surface — createTransport only needs the router to mint
 * a transport — so no worker is involved.
 */

function sendEntry(id: string, shareId: string) {
  const close = vi.fn();
  const entry = { transport: { id, close }, direction: "send", shareId };

  return { entry: entry as unknown as PeerTransport, close };
}

function live(peer: MediaPeer, shareId: string): void {
  const entry = { producer: { id: `p-${shareId}`, close: vi.fn() }, shareId };

  peer.producers.set(`p-${shareId}`, entry as unknown as PeerProducer);
}

/** A peer with no transports, and a router that mints fake ones. */
function fakeWorld() {
  let minted = 0;

  const peer: MediaPeer = {
    transports: new Map(),
    producers: new Map(),
    consumers: new Map(),
  };

  const state = {
    peerState: () => peer,
    getPeer: () => peer,
  } as unknown as RoomState;

  const createWebRtcTransport = vi.fn(async () => ({
    id: `new-${++minted}`,
    close: vi.fn(),
    iceParameters: {},
    iceCandidates: [],
    dtlsParameters: {},
  }));

  const router = {
    listenIps: [{ ip: "127.0.0.1" }],
    ensureRouter: async () => ({ createWebRtcTransport }),
  } as unknown as RouterResource;

  return { peer, state, router, createWebRtcTransport };
}

const CALL = { roomId: "r", peerId: "sharer" } as const;

/** Unwrap a successful create, or fail the test with the reason. */
function transportIdOf(created: TransportCreated): string {
  if (!created.ok)
    throw new Error(`expected a transport, got ${created.reason}`);

  return created.transportId;
}

describe("createTransport (send): one transport per share, capped per peer", () => {
  it("refuses a send transport for a share that is already live", async () => {
    const { peer, state, router, createWebRtcTransport } = fakeWorld();

    const existing = sendEntry("t-a", "s-a");

    peer.transports.set("t-a", existing.entry);
    live(peer, "s-a");

    const created = await createTransport(
      state,
      router,
      CALL.roomId,
      CALL.peerId,
      {
        direction: "send",
        shareId: "s-a",
      },
    );

    expect(created).toEqual({ ok: false, reason: "duplicate-direction" });
    expect(createWebRtcTransport).not.toHaveBeenCalled();
    expect(existing.close).not.toHaveBeenCalled();
  });

  it("sweeps every EMPTY send transport on the way in — a live one and the recv one stay", async () => {
    const { peer, state, router } = fakeWorld();

    // An abandoned start: a transport nobody ever produced on. Its
    // client can never say stop, so this create is its only way out.
    const abandoned = sendEntry("t-abandoned", "s-old");
    const liveShare = sendEntry("t-live", "s-live");
    const recv = {
      transport: { close: vi.fn() },
      direction: "recv",
    } as unknown as PeerTransport;

    peer.transports.set("t-abandoned", abandoned.entry);
    peer.transports.set("t-live", liveShare.entry);
    peer.transports.set("t-recv", recv);
    live(peer, "s-live");

    const transportId = transportIdOf(
      await createTransport(state, router, CALL.roomId, CALL.peerId, {
        direction: "send",
        shareId: "s-new",
      }),
    );

    expect(abandoned.close).toHaveBeenCalledTimes(1);
    expect(peer.transports.has("t-abandoned")).toBe(false);

    expect(liveShare.close).not.toHaveBeenCalled();
    expect(peer.transports.has("t-live")).toBe(true);
    expect(peer.transports.has("t-recv")).toBe(true);

    // The new one is registered under the share it was asked for.
    expect(peer.transports.get(transportId)).toMatchObject({
      direction: "send",
      shareId: "s-new",
    });
  });

  it("refuses a sixth live share by name, and a stopped one frees the slot", async () => {
    const { peer, state, router } = fakeWorld();

    for (const shareId of ["s1", "s2", "s3", "s4", "s5"]) live(peer, shareId);

    const sixth = await createTransport(
      state,
      router,
      CALL.roomId,
      CALL.peerId,
      {
        direction: "send",
        shareId: "s6",
      },
    );

    expect(sixth).toEqual({ ok: false, reason: "share-limit" });

    peer.producers.delete("p-s3");

    const freed = await createTransport(
      state,
      router,
      CALL.roomId,
      CALL.peerId,
      {
        direction: "send",
        shareId: "s6",
      },
    );

    expect(freed.ok).toBe(true);
  });

  it("an abandoned transport holds no cap slot — six creates in a row all land", async () => {
    const { peer, state, router, createWebRtcTransport } = fakeWorld();

    for (const shareId of ["s1", "s2", "s3", "s4", "s5", "s6"]) {
      const created = await createTransport(
        state,
        router,
        CALL.roomId,
        CALL.peerId,
        {
          direction: "send",
          shareId,
        },
      );

      expect(created.ok).toBe(true);
    }

    expect(createWebRtcTransport).toHaveBeenCalledTimes(6);
    // Nothing live, so nothing retired the empties except the sweep:
    // exactly one send transport remains, the latest.
    expect(
      [...peer.transports.values()].filter(
        (entry) => entry.direction === "send",
      ),
    ).toHaveLength(1);
  });
});

describe("createTransport (recv): the rules are unchanged", () => {
  it("refuses a new one while consumers ride the existing one", async () => {
    const { peer, state, router } = fakeWorld();
    const close = vi.fn();

    peer.transports.set("t-recv", {
      transport: { close },
      direction: "recv",
    } as unknown as PeerTransport);
    peer.consumers.set("c1", {} as never);

    const created = await createTransport(
      state,
      router,
      CALL.roomId,
      CALL.peerId,
      { direction: "recv" },
    );

    expect(created).toEqual({ ok: false, reason: "duplicate-direction" });
    expect(close).not.toHaveBeenCalled();
  });

  it("replaces an empty one", async () => {
    const { peer, state, router } = fakeWorld();
    const close = vi.fn();

    peer.transports.set("t-recv", {
      transport: { close },
      direction: "recv",
    } as unknown as PeerTransport);

    const transportId = transportIdOf(
      await createTransport(state, router, CALL.roomId, CALL.peerId, {
        direction: "recv",
      }),
    );

    expect(close).toHaveBeenCalledTimes(1);
    expect(peer.transports.has("t-recv")).toBe(false);
    expect(peer.transports.get(transportId)).toMatchObject({
      direction: "recv",
    });
  });
});
