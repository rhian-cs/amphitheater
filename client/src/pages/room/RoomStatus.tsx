import { useTranslation } from "react-i18next";
import type { PeerId, PeerView } from "@amphi/shared/protocol";
import type { EndedReason, RoomConnection } from "../../useRoomSocket";
import type { ShareProfileId } from "../../media/shareProfile";
import type { ScreenShareState } from "../../media/useScreenShare";
import type { WatchedShare } from "../../media/watchClient";
import { RenameForm } from "./RenameForm";
import { Roster } from "./Roster";
import { ShareControls } from "./ShareControls";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";
import { ShareTiles } from "./ShareTiles";

/** Ended reasons → copy keys: codes at the logic layer, prose at render.
 *
 * The four media codes are absent BY TYPE: since 4b they answer media
 * requests (share-scoped copy in ShareControls) and can no longer end
 * a connection — EndedReason excludes them, this table proves it. */
const ENDED_COPY_KEYS = {
  "connection-lost": "room.live.ended.connectionLost",
  "protocol-mismatch": "room.live.ended.protocolMismatch",
  "room-full": "room.live.ended.roomFull",
  "room-not-found": "room.live.ended.roomNotFound",
  "invalid-message": "room.live.ended.invalidMessage",
  "rate-limited": "room.live.ended.rateLimited",
} as const satisfies Record<EndedReason, string>;

/** Presentational: one component per connection phase (tested directly). */
export function RoomStatus({
  connection,
  rename,
  share,
  shareProfileId,
  onShareProfileChange,
  watched,
  onStartShare,
  onStopShare,
  audio,
}: {
  connection: RoomConnection;
  rename: (displayName: string) => void;
  share: ScreenShareState;
  shareProfileId: ShareProfileId;
  onShareProfileChange: (id: ShareProfileId) => void;
  /** Other peers' live shares — the tiles this peer watches. */
  watched: readonly WatchedShare[];
  onStartShare: () => void;
  onStopShare: () => void;
  /** The desktop shell's per-app audio choice (5c). */
  audio?: ShareAudioPickerProps;
}) {
  const { t } = useTranslation();

  switch (connection.phase) {
    case "connecting":
      return (
        <p className="mt-6 animate-pulse text-neutral-400">
          {t("room.live.connecting")}
        </p>
      );
    case "joined":
      return (
        <JoinedRoom
          you={connection.yourName}
          peers={connection.peers}
          rename={rename}
          share={share}
          shareProfileId={shareProfileId}
          onShareProfileChange={onShareProfileChange}
          watched={watched}
          onStartShare={onStartShare}
          onStopShare={onStopShare}
          audio={audio}
        />
      );
    case "ended":
      return (
        <p role="alert" className="mt-6 text-red-400">
          {t(ENDED_COPY_KEYS[connection.reason])}
        </p>
      );
  }
}

function JoinedRoom({
  you,
  peers,
  rename,
  share,
  shareProfileId,
  onShareProfileChange,
  watched,
  onStartShare,
  onStopShare,
  audio,
}: {
  you: string;
  peers: PeerView[];
  rename: (displayName: string) => void;
  share: ScreenShareState;
  shareProfileId: ShareProfileId;
  onShareProfileChange: (id: ShareProfileId) => void;
  watched: readonly WatchedShare[];
  onStartShare: () => void;
  onStopShare: () => void;
  audio?: ShareAudioPickerProps;
}) {
  const { t } = useTranslation();

  // Tiles never show this peer's own share (local preview covers it),
  // so a missing peer can only be a race — a name is still owed.
  const nameOf = (peerId: PeerId): string =>
    peers.find((peer) => peer.id === peerId)?.displayName ??
    t("room.live.watch.unknownSharer");

  return (
    <>
      <Roster you={you} peers={peers} />
      <ShareControls
        share={share}
        profileId={shareProfileId}
        onProfileChange={onShareProfileChange}
        onStart={onStartShare}
        onStop={onStopShare}
        audio={audio}
      />
      {watched.length > 0 ? (
        <ShareTiles shares={watched} nameOf={nameOf} />
      ) : share.phase === "sharing" ? null : (
        <>
          <h1 className="mt-6 flex items-center justify-center gap-3 text-xl font-semibold">
            <span className="size-2.5 animate-pulse rounded-full bg-amber-400" />
            {t("room.waiting.title")}
          </h1>
          <p className="mt-3 text-neutral-400">{t("room.waiting.body")}</p>
        </>
      )}
      <RenameForm currentName={you} onRename={rename} />
    </>
  );
}
