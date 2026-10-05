import type { MediaTeardown } from "../media/index.js";
import type { RoomRegistry } from "../rooms.js";
import { broadcastFrame, sendFrame } from "../wire.js";

/** Turns media teardown results into the frames each recipient needs. */
export function announceTeardown(
  rooms: RoomRegistry,
  roomId: string,
  teardown: MediaTeardown,
): void {
  for (const producerId of teardown.closedProducers) {
    broadcastFrame(rooms, roomId, { type: "producer-closed", producerId });
  }

  for (const { ownerPeerId, consumerId } of teardown.closedConsumers) {
    const owner = rooms
      .listPeers(roomId)
      .find((peer) => peer.id === ownerPeerId);

    if (owner) {
      sendFrame(owner.socket, { type: "consumer-closed", consumerId });
    }
  }
}
