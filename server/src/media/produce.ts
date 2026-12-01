import type { MediaKind, PeerId } from "@amphi/shared/protocol";
import type { RtpParameters } from "mediasoup/types";
import { liveShareIds, type RoomState } from "./roomState.js";
import type {
  MediaTeardown,
  ProduceOutcome,
  StoppedProducer,
} from "./types.js";

/** Produce ops: starting and stopping this peer's own shares. One
 * producer per kind per SHARE (v7) — the transport names the share. */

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

  // Scoped to this transport's share: another stream of the same peer
  // may already have a video — this one may not have two.
  const isKindTaken = [...peer.producers.values()].some(
    (existing) =>
      existing.shareId === entry.shareId && existing.producer.kind === kind,
  );

  if (isKindTaken) return { ok: false, reason: "kind-taken" };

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
    shareId: entry.shareId,
    ...(targetFps !== undefined ? { targetFps } : {}),
  });

  return { ok: true, producerId: producer.id, shareId: entry.shareId };
}

/** Null = no such producer of yours (idempotent for double-stops). */
export function stopProduce(
  state: RoomState,
  roomId: string,
  peerId: PeerId,
  producerId: string,
): StoppedProducer | null {
  const peer = state.getPeer(roomId, peerId);
  const entry = peer?.producers.get(producerId);

  if (!peer || !entry) return null;

  const { shareId } = entry;

  peer.producers.delete(producerId);
  entry.producer.close();

  const teardown: MediaTeardown = {
    closedProducers: [producerId],
    closedConsumers: [],
  };
  state.closeConsumersOf(roomId, [producerId], teardown);

  // The last producer OF THIS SHARE out retires the share's send
  // transport: only producers ride one, so a producerless share is
  // over — a new share must be allowed a fresh transport (stop →
  // share again used to answer `already-shared` until the peer left
  // as a new id). Other shares of the same peer keep theirs. Recv
  // transports never carry producers, so viewers are untouched.
  if (!liveShareIds(peer).has(shareId)) {
    for (const [id, sendEntry] of peer.transports) {
      if (sendEntry.direction !== "send" || sendEntry.shareId !== shareId) {
        continue;
      }

      sendEntry.transport.close();
      peer.transports.delete(id);
    }
  }

  return { teardown, shareId };
}
