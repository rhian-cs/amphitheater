import type { RoomView } from "@amphi/shared/rooms";
import { CAMERA_PROFILE } from "../../media/cameraCapture";
import { SHARE_PROFILES, shareProfileStorage } from "../../media/shareProfile";
import { useStoredValue } from "../../useStoredValue";
import { useScreenShares } from "../../media/useScreenShares";
import { useWatchedShares } from "../../media/useWatchedShares";
import { currentYou } from "../../roomState";
import { useRoomSocket } from "../../useRoomSocket";
import { useLayerAudio } from "../../layer/useLayerAudio";
import { RoomStatus } from "./RoomStatus";
import { useAppAudioChoice } from "./useAppAudioChoice";
import { useRoomRenameSync } from "./useRoomRenameSync";
import { useRoomChat } from "./useRoomChat";
import { useRoomTilePrefs } from "./useRoomTilePrefs";
import { useShareSurvival } from "./useShareSurvival";
import type { ShareIntent } from "./ShareDialog";

/** RoomLive: the room exists (REST checked) — now live in it via ws. */
export function RoomLive({ room }: { room: RoomView }) {
  const session = useRoomSocket(room.id);
  const sharing = useScreenShares(session.media);
  const { start, cancel, republish } = sharing;

  // The chat's UI state (task 13) lives here, not in JoinedRoom, so
  // open panel and unseen count last as long as the tab does.
  const chat = useRoomChat(session);

  // Per-stream viewer preferences (mute, volume, stats panel) live
  // here keyed by shareId so they survive tile remounts on pin/unpin
  // and server restarts that republish under the same shareId.
  const tilePrefs = useRoomTilePrefs(room.id);

  // The navbar pencil owns renaming; while this page is live, a
  // rename must also reach the server or the roster goes stale.
  useRoomRenameSync(session.rename);

  // The chosen profile sticks across visits (versioned storage
  // layer) — a sharer picks their quality once, not once per room.
  const [profileId, setProfileId] = useStoredValue(shareProfileStorage);

  // Per-app audio choice (5c): live list + persisted pick + the
  // Share-time selection — owned by the hook, not this page. The
  // bridge is a connected Audio Layer (Task 12), the only audio
  // provider a browser has. Since v7 the choice is made against the
  // live streams: an app one of them taps is taken for the next.
  const layer = useLayerAudio();
  // One bridge for both halves of app audio: the picker lists from
  // it and Start taps through it — a picker whose feeder gets a
  // different bridge (or none) shares video-only.
  const audio = useAppAudioChoice(layer.bridge, sharing.shares);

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

  // The shares' survival across connection fates — terminal ends
  // stop every capture, a fresh identity (restart) re-publishes them
  // in order — lives in its own hook beside the other room-page wiring.
  useShareSurvival(session.connection, sharing.shares, {
    stopAll: sharing.stopAll,
    republish,
  });

  // The composition root translates the dialog's intent (WC3). A
  // camera arrives as a HELD stream — the one the dialog previewed,
  // taken unstopped — under the one fixed camera profile (D3); a
  // screen runs the picker inside the confirm click with the stored
  // profile and the app-audio choice. Two flat statements, one start.
  const startShare = (intent: ShareIntent): void => {
    if (intent.source === "camera") {
      start(CAMERA_PROFILE, { source: "camera", stream: intent.stream });
      return;
    }

    start(SHARE_PROFILES[profileId], {
      audio: audio.selection,
      bridge: layer.bridge ?? undefined,
    });
  };

  return (
    <main className="flex min-h-0 w-full flex-1 flex-col">
      <RoomStatus
        roomId={room.id}
        connection={session.connection}
        reconnect={session.reconnect}
        onRetry={session.retry}
        chat={chat}
        sharing={sharing}
        watched={watched}
        tilePrefs={tilePrefs}
        onStartShare={startShare}
        onStopShare={sharing.stop}
        onCancelShare={cancel}
        shareProfileId={profileId}
        onShareProfileChange={setProfileId}
        audio={{
          apps: audio.apps,
          picked: audio.picked,
          inUse: audio.inUse,
          onToggleApp: audio.toggleApp,
          onRefresh: audio.refresh,
        }}
        layer={{
          state: layer.state,
          permission: layer.permission,
          onConnect: layer.connect,
          onDisconnect: layer.disconnect,
          onLaunch: layer.launch,
          canLaunch: layer.canLaunch,
        }}
      />
    </main>
  );
}
