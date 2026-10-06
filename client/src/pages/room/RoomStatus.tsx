import { useTranslation } from "react-i18next";
import type { PeerId, PeerView } from "@amphi/shared/protocol";
import type { EndedReason, RoomConnection } from "../../useRoomSocket";
import type { ShareProfileId } from "../../media/shareProfile";
import type { ScreenShareState } from "../../media/useScreenShare";
import type { WatchedShare } from "../../media/watchClient";
import { ERROR_COPY_KEYS } from "./ShareControls";
import { RoomHeader } from "./RoomHeader";
import { SelfPreview } from "./SelfPreview";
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
  roomId,
  connection,
  share,
  shareProfileId,
  onShareProfileChange,
  watched,
  onStartShare,
  onStopShare,
  audio,
}: {
  roomId: string;
  connection: RoomConnection;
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
          roomId={roomId}
          you={connection.yourName}
          peers={connection.peers}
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
  roomId,
  you,
  peers,
  share,
  shareProfileId,
  onShareProfileChange,
  watched,
  onStartShare,
  onStopShare,
  audio,
}: {
  roomId: string;
  you: string;
  peers: PeerView[];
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
    <div className="flex flex-1 flex-col text-left">
      <RoomHeader
        roomId={roomId}
        you={you}
        peers={peers}
        share={share}
        profileId={shareProfileId}
        onProfileChange={onShareProfileChange}
        onStart={onStartShare}
        onStop={onStopShare}
        audio={audio}
      />

      {/* The failed share's prose rides under the header — the
          button already says Try again. */}
      {share.phase === "failed" && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {t(ERROR_COPY_KEYS[share.code])}
        </p>
      )}

      {/* Content area: what the room is showing. The waiting pitch
          centers both axes; a self-preview keeps a constrained width
          until D5 gives it a stage corner. */}
      <div className="mt-6 flex min-h-0 flex-1 flex-col gap-4">
        {share.phase === "sharing" && (
          <div className="mx-auto w-full max-w-md">
            <SelfPreview stream={share.stream} />
          </div>
        )}

        {watched.length > 0 ? (
          <ShareTiles shares={watched} nameOf={nameOf} />
        ) : share.phase !== "sharing" ? (
          <div className="m-auto text-center">
            <h1 className="flex items-center justify-center gap-3 text-xl font-semibold">
              <span className="size-2.5 animate-pulse rounded-full bg-primary" />
              {t("room.waiting.title")}
            </h1>
            <p className="mt-3 text-neutral-400">{t("room.waiting.body")}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
