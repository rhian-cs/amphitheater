import { useEffect } from "react";
import type { RoomView } from "@amphi/shared/rooms";
import { useScreenShare } from "../../media/useScreenShare";
import { useRoomSocket } from "../../useRoomSocket";
import { RoomStatus } from "./RoomStatus";

/** RoomLive: the room exists (REST checked) — now live in it via ws. */
export function RoomLive({ room }: { room: RoomView }) {
  const session = useRoomSocket(room.id);
  const { share, start, stop } = useScreenShare(session.media);

  // A dead room takes its share with it: the socket is gone, so the
  // producers are too — stop the capture instead of letting the local
  // preview outlive the session.
  useEffect(() => {
    if (session.connection.phase === "ended") stop();
  }, [session.connection.phase, stop]);

  return (
    <main className="w-full max-w-3xl text-center">
      <p className="font-mono text-sm text-neutral-500">{room.id}</p>
      <RoomStatus
        connection={session.connection}
        rename={session.rename}
        share={share}
        onStartShare={start}
        onStopShare={stop}
      />
    </main>
  );
}
