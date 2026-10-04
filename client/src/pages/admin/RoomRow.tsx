import type { AdminRoomView } from "@amphi/shared/admin";
import { formatTimestamp } from "./format";

/** One room: lifecycle + live occupancy. */
export function RoomRow({ room }: { room: AdminRoomView }) {
  return (
    <tr className="border-t border-neutral-800">
      <td className="py-1.5 pr-4 font-mono">{room.id}</td>
      <td className="py-1.5 pr-4">{formatTimestamp(room.createdAt)}</td>
      <td className="py-1.5 pr-4">{formatTimestamp(room.expiresAt)}</td>
      <td className="py-1.5">{room.peerCount}</td>
    </tr>
  );
}
