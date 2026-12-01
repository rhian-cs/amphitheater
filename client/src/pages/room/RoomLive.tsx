import type { RoomView } from "@amphi/shared/rooms";
import { SHARE_PROFILES, shareProfileStorage } from "../../media/shareProfile";
import { useStoredValue } from "../../useStoredValue";
import { toShareState, useScreenShares } from "../../media/useScreenShares";
import { useWatchedShares } from "../../media/useWatchedShares";
import { currentYou } from "../../roomState";
import { useRoomSocket } from "../../useRoomSocket";
import { useLayerAudio } from "../../layer/useLayerAudio";
import { RoomStatus } from "./RoomStatus";
import { useAppAudioChoice } from "./useAppAudioChoice";
import { useRoomRenameSync } from "./useRoomRenameSync";
import { useRoomChat } from "./useRoomChat";
import { useShareSurvival } from "./useShareSurvival";

/** RoomLive: the room exists (REST checked) — now live in it via ws. */
export function RoomLive({ room }: { room: RoomView }) {
  const session = useRoomSocket(room.id);
  const sharing = useScreenShares(session.media);
  // The controls are still singular (MS3a): they read the collection
  // through the single view, and the header's Stop stops everything.
  const share = toShareState(sharing);
  const { start, cancel, republish } = sharing;

  // The chat's UI state (task 13) lives here, not in JoinedRoom: open
  // panel and unseen count must survive the remount every reconnect
  // blip brings, and last exactly as long as the tab does.
  const chat = useRoomChat(session);

  // The navbar pencil owns renaming; while this page is live, a
  // rename must also reach the server or the roster goes stale.
  useRoomRenameSync(session.rename);

  // The chosen profile sticks across visits (versioned storage
  // layer) — a sharer picks their quality once, not once per room.
  const [profileId, setProfileId] = useStoredValue(shareProfileStorage);

  // Per-app audio choice (5c): live list + persisted pick + the
  // Share-time selection — owned by the hook, not this page. The
  // bridge is a connected Audio Layer (Task 12), the only audio
  // provider a browser has.
  const layer = useLayerAudio();
  // One bridge for both halves of app audio: the picker lists from
  // it and Start taps through it — a picker whose feeder gets a
  // different bridge (or none) shares video-only.
  const audio = useAppAudioChoice(layer.bridge);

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

  return (
    <main className="flex min-h-0 w-full flex-1 flex-col">
      <RoomStatus
        roomId={room.id}
        connection={session.connection}
        reconnect={session.reconnect}
        onRetry={session.retry}
        chat={chat}
        share={share}
        selfStreams={sharing.shares}
        watched={watched}
        onStartShare={() =>
          start(SHARE_PROFILES[profileId], {
            audio: audio.selection,
            bridge: layer.bridge ?? undefined,
          })
        }
        onStopShare={sharing.stopAll}
        onCancelShare={cancel}
        shareProfileId={profileId}
        onShareProfileChange={setProfileId}
        audio={{
          apps: audio.apps,
          picked: audio.picked,
          onToggleApp: audio.toggleApp,
          onRefresh: audio.refresh,
        }}
        layer={{
          state: layer.state,
          permission: layer.permission,
          onConnect: layer.connect,
          onDisconnect: layer.disconnect,
        }}
      />
    </main>
  );
}
