import type { MediaKind, PeerId } from "@amphi/shared/protocol";
import type { RtpParameters } from "mediasoup/types";
import type { RoomState } from "./roomState.js";
import type { MediaTeardown, ProduceOutcome } from "./types.js";

/** Produce ops: starting and stopping this peer's own shares. */

export async function produce(
  state: RoomState,
  roomId: string,
  peerId: PeerId,
  transportId: string,
  kind: MediaKind,
  rtpParameters: object,
  targetFps?: number,
): Promise<ProduceOutcome> {
  const peer = state.getPeer(roomId, peerId);

  if (!peer) return { ok: false, reason: "unknown-transport" };

  const entry = peer.transports.get(transportId);

  if (!entry) return { ok: false, reason: "unknown-transport" };
  if (entry.direction !== "send")
    return { ok: false, reason: "wrong-direction" };

  const kindTaken = [...peer.producers.values()].some(
    ({ producer }) => producer.kind === kind,
  );

  if (kindTaken) return { ok: false, reason: "kind-taken" };

  const producer = await entry.transport.produce({
    kind,
    rtpParameters: rtpParameters as RtpParameters,
  });

  // The peer may have left while mediasoup was setting up.
  if (!state.getPeer(roomId, peerId)?.transports.has(transportId)) {
    producer.close();

    return { ok: false, reason: "peer-gone" };
  }

  peer.producers.set(producer.id, {
    producer,
    ...(targetFps !== undefined ? { targetFps } : {}),
  });

  return { ok: true, producerId: producer.id };
}

/** Null = no such producer of yours (idempotent for double-stops). */
export function stopProduce(
  state: RoomState,
  roomId: string,
  peerId: PeerId,
  producerId: string,
): MediaTeardown | null {
  const peer = state.getPeer(roomId, peerId);
  const entry = peer?.producers.get(producerId);

  if (!peer || !entry) return null;

  peer.producers.delete(producerId);
  entry.producer.close();

  const teardown: MediaTeardown = {
    closedProducers: [producerId],
    closedConsumers: [],
  };
  state.closeConsumersOf(roomId, [producerId], teardown);

  // The last producer out retires the send transport: only producers
  // ride one, so producers-empty means the share is over — the next
  // share must be allowed a fresh transport (stop → share again used
  // to answer `already-shared` until the peer left as a new id).
  // Recv transports never carry producers, so viewers are untouched.
  if (peer.producers.size === 0) {
    for (const [id, entry] of peer.transports) {
      if (entry.direction !== "send") continue;

      entry.transport.close();
      peer.transports.delete(id);
    }
  }

  return teardown;
}
