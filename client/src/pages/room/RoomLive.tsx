import type { RoomView } from "@amphi/shared/rooms";
import { useRoomSocket } from "../../useRoomSocket";
import { RoomStatus } from "./RoomStatus";

/** RoomLive: the room exists (REST checked) — now live in it via ws. */
export function RoomLive({ room }: { room: RoomView }) {
  const { connection, rename } = useRoomSocket(room.id);

  return (
    <main className="w-full max-w-3xl text-center">
      <p className="font-mono text-sm text-neutral-500">{room.id}</p>
      <RoomStatus connection={connection} rename={rename} />
    </main>
  );
}
