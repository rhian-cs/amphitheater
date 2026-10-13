import type { PeerId } from "@amphi/shared/protocol";
import type { RtpCapabilities } from "mediasoup/types";
import type { RoomState } from "./roomState.js";
import type { RouterResource } from "./routerResource.js";
import type { ConsumeOutcome } from "./types.js";

/** Consume ops: receiving another peer's producer on a recv transport. */

export async function consume(
  state: RoomState,
  router: RouterResource,
  roomId: string,
  peerId: PeerId,
  transportId: string,
  producerId: string,
  rtpCapabilities: object,
): Promise<ConsumeOutcome> {
  const peer = state.getPeer(roomId, peerId);

  if (!peer) return { ok: false, reason: "unknown-transport" };

  const entry = peer.transports.get(transportId);

  if (!entry) return { ok: false, reason: "unknown-transport" };
  if (entry.direction !== "recv")
    return { ok: false, reason: "wrong-direction" };

  // Own producers read as unknown: sharers preview their local
  // track, the SFU never loops a share back to its author.
  const found = state.findProducer(roomId, producerId);

  if (!found || found.ownerPeerId === peerId) {
    return { ok: false, reason: "unknown-producer" };
  }

  const mediasoupRouter = await router.ensureRouter();
  const caps = rtpCapabilities as RtpCapabilities;

  if (!mediasoupRouter.canConsume({ producerId, rtpCapabilities: caps })) {
    return { ok: false, reason: "not-consumable" };
  }

  // One consumer per producer per peer — the produce/kind-taken
  // lesson applied to the recv side. Without this, replaying valid
  // consume frames mints unbounded consumers (each an independent
  // forwarding copy with its own RTX buffer — CPU, bandwidth, and
  // exactly the OUT-bytes counter netHistory bills by) at the rate
  // limit's pace; with it, a duplicate is one create+close of churn.
  // Replace, not reject: a legit re-subscribe (say, after rebuilding
  // the recv transport) still ends up with a working consumer, and
  // the reply shape never changes. The old consumer's close is
  // silent — the reply carries its replacement.
  for (const [existingId, existing] of peer.consumers) {
    if (existing.producerId !== producerId || existing.closed) continue;

    peer.consumers.delete(existingId);
    existing.close();
    break;
  }

  // Unpaused from the start: at this scale the client attaches the
  // track immediately and the jitter buffer covers the gap. (The
  // paused-then-resume dance is available if 4c ever needs it.)
  const consumer = await entry.transport.consume({
    producerId,
    rtpCapabilities: caps,
    paused: false,
  });

  if (!state.getPeer(roomId, peerId)?.transports.has(transportId)) {
    consumer.close();

    return { ok: false, reason: "peer-gone" };
  }

  peer.consumers.set(consumer.id, consumer);

  return {
    ok: true,
    consumerId: consumer.id,
    kind: consumer.kind,
    rtpParameters: consumer.rtpParameters,
  };
}

/** True if a consumer of yours was stopped. */
export function stopConsume(
  state: RoomState,
  roomId: string,
  peerId: PeerId,
  consumerId: string,
): boolean {
  const peer = state.getPeer(roomId, peerId);
  const consumer = peer?.consumers.get(consumerId);

  if (!peer || !consumer) return false;

  peer.consumers.delete(consumerId);
  consumer.close();

  return true;
}
