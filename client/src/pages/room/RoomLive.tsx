import { useEffect } from "react";
import type { RoomView } from "@amphi/shared/rooms";
import { SHARE_PROFILES, shareProfileStorage } from "../../media/shareProfile";
import { useStoredValue } from "../../useStoredValue";
import { useScreenShare } from "../../media/useScreenShare";
import { useWatchedShares } from "../../media/useWatchedShares";
import { currentYou } from "../../roomState";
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

  // The peer id while it holds a seat — THROUGH a blip (ROOM4): a
  // reconnecting session keeps its frozen seat, the server-side
  // consumers keep flowing, and the tiles don't blink out at the
  // first dropped socket. Give-up or a fresh identity (seat lost,
  // rejoined fresh) unwinds the watcher via `you` changing.
  const you = currentYou(session.connection);
  const { shares: watched } = useWatchedShares(
    session.media,
    you,
    session.producers,
  );

  // Only a TERMINAL end takes the share with it (ROOM4): give-up or
  // a server verdict — the socket is gone for good, so the producers
  // are too, and the capture must not outlive the session as a ghost
  // local preview. A reconnecting blip keeps it: server-side the
  // producers ride out grace (ROOM3) and a resume re-attaches them.
  useEffect(() => {
    if (session.connection.phase === "ended") stop();
  }, [session.connection.phase, stop]);

  return (
    <main className="flex min-h-0 w-full flex-1 flex-col">
      <RoomStatus
        roomId={room.id}
        connection={session.connection}
        reconnect={session.reconnect}
        onRetry={session.retry}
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
