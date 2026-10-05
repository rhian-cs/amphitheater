import type { PeerId } from "@amphi/shared/protocol";
import type { RoomState } from "./roomState.js";
import { EMPTY_TEARDOWN, type MediaTeardown } from "./types.js";

/** Full-teardown ops: a peer leaving, a room dying. */

/** Tears a leaving peer down completely; returns what closed to announce. */
export function removePeer(
  state: RoomState,
  roomId: string,
  peerId: PeerId,
): MediaTeardown {
  const room = state.getRoom(roomId);
  const peer = room?.get(peerId);

  if (!room || !peer) return { ...EMPTY_TEARDOWN };

  // Capture ids before closing: transports cascade their own
  // producers/consumers, and the ids drive the announcements.
  const producerIds = [...peer.producers.keys()];
  const teardown: MediaTeardown = {
    closedProducers: producerIds,
    closedConsumers: [],
  };

  for (const entry of peer.transports.values()) {
    entry.transport.close();
  }

  state.closeConsumersOf(roomId, producerIds, teardown);

  state.deletePeer(roomId, peerId);

  return teardown;
}

/**
 * Safety net for room reap — reaped rooms are empty, so there is
 * nothing to announce; this just guarantees no media state survives
 * a room the registry forgot.
 */
export function closeRoom(state: RoomState, roomId: string): void {
  const room = state.getRoom(roomId);

  if (!room) return;

  for (const peer of room.values()) {
    for (const entry of peer.transports.values()) {
      entry.transport.close();
    }
  }

  state.deleteRoom(roomId);
}
