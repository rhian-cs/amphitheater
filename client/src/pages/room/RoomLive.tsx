import { useEffect } from "react";
import type { RoomView } from "@amphi/shared/rooms";
import { SHARE_PROFILES, shareProfileStorage } from "../../media/shareProfile";
import { useStoredValue } from "../../useStoredValue";
import { useScreenShare } from "../../media/useScreenShare";
import { useWatchedShares } from "../../media/useWatchedShares";
import { useRoomSocket } from "../../useRoomSocket";
import { RoomStatus } from "./RoomStatus";
import { useAppAudioChoice } from "./useAppAudioChoice";
import { useRoomRenameSync } from "./useRoomRenameSync";

/** RoomLive: the room exists (REST checked) — now live in it via ws. */
export function RoomLive({ room }: { room: RoomView }) {
  const session = useRoomSocket(room.id);
  const { share, start, stop, cancel } = useScreenShare(session.media);

  // The navbar pencil owns renaming; while this page is live, a
  // rename must also reach the server or the roster goes stale.
  useRoomRenameSync(session.rename);

  // The chosen profile sticks across visits (versioned storage
  // layer) — a sharer picks their quality once, not once per room.
  const [profileId, setProfileId] = useStoredValue(shareProfileStorage);

  // Per-app audio choice (5c): live list + persisted pick + the
  // Share-time selection — all owned by the hook, not this page.
  const audio = useAppAudioChoice();

  const you =
    session.connection.phase === "joined" ? session.connection.you : undefined;
  const { shares: watched } = useWatchedShares(
    session.media,
    you,
    session.producers,
  );

  // A dead room takes its share with it: the socket is gone, so the
  // producers are too — stop the capture instead of letting the local
  // preview outlive the session. (The watcher closes itself on the
  // same transition — see useWatchedShares.)
  useEffect(() => {
    if (session.connection.phase === "ended") stop();
  }, [session.connection.phase, stop]);

  return (
    <main className="flex min-h-0 w-full flex-1 flex-col">
      <RoomStatus
        roomId={room.id}
        connection={session.connection}
        share={share}
        watched={watched}
        onStartShare={() =>
          start(
            SHARE_PROFILES[profileId],
            audio.selection ? { audio: audio.selection } : undefined,
          )
        }
        onStopShare={stop}
        onCancelShare={cancel}
        shareProfileId={profileId}
        onShareProfileChange={setProfileId}
        audio={{
          apps: audio.apps,
          mode: audio.mode,
          picked: audio.picked,
          onModeChange: audio.setMode,
          onToggleApp: audio.toggleApp,
          onRefresh: audio.refresh,
        }}
      />
    </main>
  );
}
