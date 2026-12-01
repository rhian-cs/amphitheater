import type { PeerId } from "@amphi/shared/protocol";
import { MAX_SHARES_PER_PEER } from "@amphi/shared/protocol";
import type { DtlsParameters } from "mediasoup/types";
import { liveShareIds, type RoomState } from "./roomState.js";
import type { RouterResource } from "./routerResource.js";
import type {
  PeerTransport,
  TransportCreated,
  TransportSpec,
} from "./types.js";

/** Transport ops: one recv transport per peer, one send transport per
 * share (v7). The two directions have different rules, so each has its
 * own gate; both end in the same mediasoup handshake. */

export async function createTransport(
  state: RoomState,
  router: RouterResource,
  roomId: string,
  peerId: PeerId,
  spec: TransportSpec,
): Promise<TransportCreated> {
  return spec.direction === "send"
    ? createSendTransport(state, router, roomId, peerId, spec.shareId)
    : createRecvTransport(state, router, roomId, peerId);
}

/**
 * A send transport for ONE share. Refused while that share is already
 * live (its producers ride its first transport) and at the peer's cap.
 *
 * Every EMPTY send transport is retired on the way in: only one start
 * is ever in flight per client, so an empty one is an abandoned
 * pipeline — a start that died between frames, whose client can never
 * say stop (nothing landed to stop). Without this each failed start
 * would strand a transport until the peer left.
 */
async function createSendTransport(
  state: RoomState,
  router: RouterResource,
  roomId: string,
  peerId: PeerId,
  shareId: string,
): Promise<TransportCreated> {
  const peer = state.peerState(roomId, peerId);

  const liveShares = liveShareIds(peer);

  if (liveShares.has(shareId)) {
    return { ok: false, reason: "duplicate-direction" };
  }

  if (liveShares.size >= MAX_SHARES_PER_PEER) {
    return { ok: false, reason: "share-limit" };
  }

  for (const [id, entry] of peer.transports) {
    if (entry.direction !== "send" || liveShares.has(entry.shareId)) {
      continue;
    }

    entry.transport.close();
    peer.transports.delete(id);
  }

  return openTransport(
    state,
    router,
    roomId,
    peerId,
    { direction: "send", shareId },
  );
}

/**
 * The peer's one recv transport. An existing one only refuses a new
 * one while consumers ride it — that's a live watch. An empty one is
 * an abandoned pipeline (the watcher's own start that died), so it is
 * replaced, or one failed watch would strand the direction until the
 * peer left.
 */
async function createRecvTransport(
  state: RoomState,
  router: RouterResource,
  roomId: string,
  peerId: PeerId,
): Promise<TransportCreated> {
  const peer = state.peerState(roomId, peerId);
  const isOccupied = peer.consumers.size > 0;

  for (const [id, entry] of peer.transports) {
    if (entry.direction !== "recv") continue;

    if (isOccupied) return { ok: false, reason: "duplicate-direction" };

    entry.transport.close();
    peer.transports.delete(id);
  }

  return openTransport(state, router, roomId, peerId, { direction: "recv" });
}

/** The mediasoup side, shared by both directions: router up, transport
 * created, registered — unless the peer left while that ran. */
async function openTransport(
  state: RoomState,
  router: RouterResource,
  roomId: string,
  peerId: PeerId,
  spec: TransportSpec,
): Promise<TransportCreated> {
  const mediasoupRouter = await router.ensureRouter();
  const transport = await mediasoupRouter.createWebRtcTransport({
    listenIps: router.listenIps,
  });

  // The peer may have left while the transport was being created.
  // Looked up again on purpose: this is the state that exists NOW.
  const peer = state.getPeer(roomId, peerId);

  if (!peer) {
    transport.close();

    return { ok: false, reason: "peer-gone" };
  }

  const entry: PeerTransport =
    spec.direction === "send"
      ? { transport, direction: "send", shareId: spec.shareId }
      : { transport, direction: "recv" };

  peer.transports.set(transport.id, entry);

  return {
    ok: true,
    transportId: transport.id,
    iceParameters: transport.iceParameters,
    iceCandidates: transport.iceCandidates,
    dtlsParameters: transport.dtlsParameters,
  };
}

/** False = unknown/not-yours transport id; mediasoup errors throw. */
export async function connectTransport(
  state: RoomState,
  roomId: string,
  peerId: PeerId,
  transportId: string,
  dtlsParameters: object,
): Promise<boolean> {
  const entry = state.getPeer(roomId, peerId)?.transports.get(transportId);

  if (!entry) return false;

  // Opaque on the wire, concrete at the mediasoup boundary —
  // mediasoup validates the struct here.
  await entry.transport.connect({
    dtlsParameters: dtlsParameters as DtlsParameters,
  });

  return true;
}
