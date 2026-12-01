import type {
  MediaDirection,
  PeerId,
  ProducerView,
} from "@amphi/shared/protocol";
import type { Producer, WebRtcTransport } from "mediasoup/types";
import type { MediaPeer, MediaTeardown } from "./types.js";

/**
 * The bookkeeping maps behind the SFU: roomId → peerId → media
 * state. Pure lookup/registration plus the close() cascades —
 * nothing here CREATES mediasoup objects; the op files drive those
 * against this state.
 *
 * v7: a share is the set of producers under one `shareId`, and it is
 * LIVE while it has at least one of them — the one truth the transport
 * and produce ops key their per-share rules on.
 */

export type RoomState = ReturnType<typeof createRoomState>;

/** The shares a peer currently has producers under. */
export function liveShareIds(peer: MediaPeer): Set<string> {
  return new Set([...peer.producers.values()].map((entry) => entry.shareId));
}

export function createRoomState() {
  const rooms = new Map<string, Map<PeerId, MediaPeer>>();

  function dropRoomIfEmpty(roomId: string): void {
    const room = rooms.get(roomId);

    if (room && room.size === 0) rooms.delete(roomId);
  }

  return {
    /** The peer's state, created on first use. */
    peerState(roomId: string, peerId: PeerId): MediaPeer {
      let room = rooms.get(roomId);

      if (!room) {
        room = new Map();
        rooms.set(roomId, room);
      }

      let peer = room.get(peerId);

      if (!peer) {
        peer = {
          transports: new Map(),
          producers: new Map(),
          consumers: new Map(),
        };
        room.set(peerId, peer);
      }

      return peer;
    },

    getPeer(roomId: string, peerId: PeerId): MediaPeer | undefined {
      return rooms.get(roomId)?.get(peerId);
    },

    getRoom(roomId: string): Map<PeerId, MediaPeer> | undefined {
      return rooms.get(roomId);
    },

    /** Room-wide producer lookup by id (drives consume + self-consume guard). */
    findProducer(
      roomId: string,
      producerId: string,
    ): { ownerPeerId: PeerId; producer: Producer } | undefined {
      const room = rooms.get(roomId);

      if (!room) return undefined;

      for (const [ownerPeerId, peer] of room) {
        const entry = peer.producers.get(producerId);

        if (entry) return { ownerPeerId, producer: entry.producer };
      }

      return undefined;
    },

    /** Closes every consumer in the room attached to any of `producerIds`. */
    closeConsumersOf(
      roomId: string,
      producerIds: readonly string[],
      teardown: MediaTeardown,
    ): void {
      const room = rooms.get(roomId);

      if (!room) return;

      const ids = new Set(producerIds);

      for (const [ownerPeerId, peer] of room) {
        for (const [consumerId, consumer] of peer.consumers) {
          if (!ids.has(consumer.producerId)) continue;

          peer.consumers.delete(consumerId);
          consumer.close();
          teardown.closedConsumers.push({ ownerPeerId, consumerId });
        }
      }
    },

    deletePeer(roomId: string, peerId: PeerId): void {
      rooms.get(roomId)?.delete(peerId);
      dropRoomIfEmpty(roomId);
    },

    /** Read-only walk of every live transport — the network sampler's
     *  view. Ordering is Map order; observers must not mutate. */
    forEachTransport(
      visit: (
        roomId: string,
        peerId: PeerId,
        entry: { transport: WebRtcTransport; direction: MediaDirection },
      ) => void,
    ): void {
      for (const [roomId, room] of rooms) {
        for (const [peerId, peer] of room) {
          for (const entry of peer.transports.values()) {
            visit(roomId, peerId, entry);
          }
        }
      }
    },

    deleteRoom(roomId: string): void {
      rooms.delete(roomId);
    },

    /** Live shares of a room — welcome's late-join catch-up snapshot. */
    listProducers(roomId: string): ProducerView[] {
      const room = rooms.get(roomId);

      if (!room) return [];

      const views: ProducerView[] = [];

      for (const [ownerPeerId, peer] of room) {
        for (const {
          producer,
          shareId,
          targetFps,
        } of peer.producers.values()) {
          views.push({
            peerId: ownerPeerId,
            producerId: producer.id,
            shareId,
            kind: producer.kind,
            ...(targetFps !== undefined ? { targetFps } : {}),
          });
        }
      }

      return views;
    },
  };
}
