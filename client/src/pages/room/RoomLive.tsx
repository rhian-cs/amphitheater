import type { RoomView } from "@amphi/shared/rooms";
import { SHARE_PROFILES, shareProfileStorage } from "../../media/shareProfile";
import { useStoredValue } from "../../useStoredValue";
import { useScreenShare } from "../../media/useScreenShare";
import { useWatchedShares } from "../../media/useWatchedShares";
import { currentYou } from "../../roomState";
import { useRoomSocket } from "../../useRoomSocket";
import { desktopBridge } from "../../desktop";
import { useLayerAudio } from "../../layer/useLayerAudio";
import { RoomStatus } from "./RoomStatus";
import { useAppAudioChoice } from "./useAppAudioChoice";
import { useRoomRenameSync } from "./useRoomRenameSync";
import { useShareSurvival } from "./useShareSurvival";

/** RoomLive: the room exists (REST checked) — now live in it via ws. */
export function RoomLive({ room }: { room: RoomView }) {
  const session = useRoomSocket(room.id);
  const { share, start, stop, cancel, republish } = useScreenShare(
    session.media,
  );

  // The navbar pencil owns renaming; while this page is live, a
  // rename must also reach the server or the roster goes stale.
  useRoomRenameSync(session.rename);

  // The chosen profile sticks across visits (versioned storage
  // layer) — a sharer picks their quality once, not once per room.
  const [profileId, setProfileId] = useStoredValue(shareProfileStorage);

  // Per-app audio choice (5c): live list + persisted pick + the
  // Share-time selection — owned by the hook, not this page. The
  // bridge is whichever audio provider is live: the Linux shell, or
  // (browsers and non-Linux shells, Task 12) a connected Audio Layer.
  const shell = desktopBridge();
  const shellAudio = shell && shell.platform === "linux" ? shell : null;
  const layer = useLayerAudio();
  // One bridge for both halves of app audio: the picker lists from
  // it and Start taps through it — a picker whose feeder gets a
  // different bridge (or none) shares video-only.
  const audioBridge = shellAudio ?? layer.bridge;
  const audio = useAppAudioChoice(audioBridge);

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

  // The share's survival across connection fates — terminal ends
  // stop the capture, a fresh identity (restart) re-publishes it —
  // lives in its own hook beside the other room-page wiring.
  useShareSurvival(session.connection, share, { stop, republish });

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
          start(SHARE_PROFILES[profileId], {
            audio: audio.selection,
            bridge: audioBridge ?? undefined,
          })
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
        layer={
          shellAudio
            ? undefined
            : {
                state: layer.state,
                permission: layer.permission,
                onConnect: layer.connect,
                onDisconnect: layer.disconnect,
              }
        }
      />
    </main>
  );
}
