import { useTranslation } from "react-i18next";
import { RotateCw, WifiOff } from "lucide-react";
import type { PeerId, PeerView } from "@amphi/shared/protocol";
import type { EndedReason, RoomConnection } from "../../roomState";
import { useMediaQuery } from "../../useMediaQuery";
import type { ShareProfileId } from "../../media/shareProfile";
import type { ShareSessionView } from "../../media/useScreenShares";
import type { WatchedShare } from "../../media/watchClient";
import { ERROR_COPY_KEYS } from "./ShareControls";
import { RoomHeader } from "./RoomHeader";
import { ChatDock } from "./ChatDock";
import { ChatSheet } from "./ChatSheet";
import type { RoomChat } from "./useRoomChat";
import type { RoomTilePrefs } from "./useRoomTilePrefs";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";
import { ShareTiles } from "./ShareTiles";
import type { ShareIntent } from "./ShareDialog";

import type { LayerConnectProps } from "./LayerConnect";

/** The chat's two shells (task 13): docked beside the stage from `sm`
 * up, a ~90% sheet below — the shell is chosen by media query, never
 * hidden with CSS (a shown modal <dialog> makes the rest of the page
 * inert even when it is `display: none`). Tailwind's `sm` is 640 px. */
const DESKTOP_CHAT_QUERY = "(min-width: 640px)";

/** Ended reasons → copy keys: codes at the logic layer, prose at render.
 *
 * The four media codes are absent BY TYPE: since 4b they answer media
 * requests (share-scoped copy in ShareControls) and can no longer end
 * a connection — EndedReason excludes them, this table proves it. */
const ENDED_COPY_KEYS = {
  "connection-lost": "room.live.ended.connectionLost",
  "reconnect-timeout": "room.live.ended.reconnectTimeout",
  "protocol-mismatch": "room.live.ended.protocolMismatch",
  "room-full": "room.live.ended.roomFull",
  "room-not-found": "room.live.ended.roomNotFound",
  "invalid-message": "room.live.ended.invalidMessage",
  "invalid-state": "room.live.ended.invalidState",
  "rate-limited": "room.live.ended.rateLimited",
  "server-restarting": "room.live.ended.serverRestarting",
} as const satisfies Record<EndedReason, string>;

/** Presentational: one component per connection phase (tested directly). */
export function RoomStatus({
  roomId,
  connection,
  reconnect,
  onRetry,
  chat,
  sharing,
  shareProfileId,
  onShareProfileChange,
  watched,
  tilePrefs,
  onStartShare,
  onStopShare,
  onCancelShare,
  audio,
  layer,
}: {
  roomId: string;
  connection: RoomConnection;
  /** The retry loop's countdown, while it owns the session (ROOM4). */
  reconnect: { secondsLeft: number } | null;
  /** Manual second chance after give-up (ROOM4). */
  onRetry: () => void;
  /** The room's chat (task 13): log, open state, unseen count, send. */
  chat: RoomChat;
  /** The share session as the UI reads it: the header button's rule,
   * the failed line, and this peer's own veiled SelfTiles. */
  sharing: ShareSessionView;
  shareProfileId: ShareProfileId;
  onShareProfileChange: (id: ShareProfileId) => void;
  /** Other peers' live shares — the tiles this peer watches. */
  watched: readonly WatchedShare[];
  /** Per-stream mute, volume, and stats-open state (owned by RoomLive). */
  tilePrefs: RoomTilePrefs;
  onStartShare: (intent: ShareIntent) => void;
  /** Ends ONE of this peer's own streams — a tile's Stop button. */
  onStopShare: (shareId: string) => void;
  onCancelShare: () => void;
  /** The connected bridge's per-app audio choice; apps null means no bridge yet. */
  audio?: ShareAudioPickerProps;
  /** The Audio Layer offer when no bridge is connected (Task 12). */
  layer?: LayerConnectProps;
}) {
  const { t } = useTranslation();

  // Joined and frozen-reconnecting share ONE wrapper tree so
  // `JoinedRoom` (its pins, video elements, and popovers) never
  // unmounts across a reconnect blip (ROOM4) — only the banner
  // slot toggles and the inner container dims/goes inert.
  if (connection.phase === "joined" || connection.phase === "reconnecting") {
    const joined =
      connection.phase === "joined" ? connection : connection.joined;

    if (joined) {
      const isReconnecting = connection.phase === "reconnecting";

      return (
        <div className="flex min-h-0 flex-1 flex-col text-left">
          {isReconnecting && (
            <ReconnectBanner secondsLeft={reconnect?.secondsLeft ?? 0} />
          )}
          <div
            aria-busy={isReconnecting || undefined}
            className={
              isReconnecting
                ? "pointer-events-none flex min-h-0 flex-1 flex-col opacity-60"
                : "flex min-h-0 flex-1 flex-col"
            }
          >
            <JoinedRoom
              roomId={roomId}
              you={joined.yourName}
              isSelfVisitor={joined.isSelfVisitor}
              peers={joined.peers}
              chat={chat}
              sharing={sharing}
              shareProfileId={shareProfileId}
              onShareProfileChange={onShareProfileChange}
              watched={watched}
              tilePrefs={tilePrefs}
              onStartShare={onStartShare}
              onStopShare={onStopShare}
              onCancelShare={onCancelShare}
              audio={audio}
              layer={layer}
            />
          </div>
        </div>
      );
    }

    // Dropped before the first welcome: nothing to freeze —
    // the connecting pulse under the banner says what's true.
    return (
      <div className="flex min-h-0 flex-1 flex-col text-left">
        <ReconnectBanner secondsLeft={reconnect?.secondsLeft ?? 0} />
        <p className="mt-6 animate-pulse text-neutral-400">
          {t("room.live.connecting")}
        </p>
      </div>
    );
  }

  switch (connection.phase) {
    case "connecting":
      return (
        <p className="mt-6 animate-pulse text-neutral-400">
          {t("room.live.connecting")}
        </p>
      );
    case "ended":
      return (
        <div className="mt-6">
          <p role="alert" className="text-red-400">
            {t(ENDED_COPY_KEYS[connection.reason])}
          </p>
          {/* Give-up is the one end the client itself caused (ROOM4) —
              and the one it can undo with a click, same identity. */}
          {connection.reason === "reconnect-timeout" && (
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 transition hover:border-primary hover:text-primary-strong"
            >
              <RotateCw className="size-4" aria-hidden />
              {t("room.live.reconnect.retry")}
            </button>
          )}
        </div>
      );
  }
}

/** The retry loop's face (ROOM4): what happened, how long the seat
 * is being held, zero affordances — the loop is driving. */
function ReconnectBanner({ secondsLeft }: { secondsLeft: number }) {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      className="mt-4 flex items-center gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-300"
    >
      <WifiOff className="size-4 shrink-0" aria-hidden />
      <span>
        {t("room.live.reconnecting.banner", { seconds: secondsLeft })}
      </span>
    </div>
  );
}

function JoinedRoom({
  roomId,
  you,
  isSelfVisitor,
  peers,
  chat,
  sharing,
  shareProfileId,
  onShareProfileChange,
  watched,
  tilePrefs,
  onStartShare,
  onStopShare,
  onCancelShare,
  audio,
  layer,
}: {
  roomId: string;
  you: string;
  /** The server's verdict on this join (audit L3) — roster badge. */
  isSelfVisitor: boolean;
  peers: PeerView[];
  chat: RoomChat;
  sharing: ShareSessionView;
  shareProfileId: ShareProfileId;
  onShareProfileChange: (id: ShareProfileId) => void;
  watched: readonly WatchedShare[];
  tilePrefs: RoomTilePrefs;
  onStartShare: (intent: ShareIntent) => void;
  onStopShare: (shareId: string) => void;
  onCancelShare: () => void;
  audio?: ShareAudioPickerProps;
  layer?: LayerConnectProps;
}) {
  const { t } = useTranslation();
  const hasDock = useMediaQuery(DESKTOP_CHAT_QUERY);

  // Tiles never show this peer's own share (local preview covers it),
  // so a missing peer can only be a race — a name is still owed, but
  // no badge: an unknown peer's standing is unknown, and a wrong tag
  // is worse than none. `connected` defaults optimistic for the same
  // reason; the roster knows better (it holds the full row).
  const nameOf = (
    peerId: PeerId,
  ): { name: string; isVisitor: boolean; connected: boolean } => {
    const peer = peers.find((entry) => entry.id === peerId);

    return {
      name: peer?.displayName ?? t("room.live.watch.unknownSharer"),
      isVisitor: peer?.isVisitor ?? false,
      connected: peer?.connected ?? true,
    };
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col text-left">
      <RoomHeader
        roomId={roomId}
        you={you}
        isSelfVisitor={isSelfVisitor}
        peers={peers}
        chat={chat}
        sharing={sharing}
        profileId={shareProfileId}
        onProfileChange={onShareProfileChange}
        onStart={onStartShare}
        onCancel={onCancelShare}
        audio={audio}
        layer={layer}
      />

      {/* The failed attempt's prose rides under the header — the
          button already says Try again. It shows beside live streams
          too: a second start that failed while the first still
          * runs. Read off the session, not the button: a failure on
          * record is news whatever the button's state. */}
      {sharing.failure && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {t(ERROR_COPY_KEYS[sharing.failure])}
        </p>
      )}

      {/* The stage and the chat dock, side by side: the dock shrinks
          the stage (resizable by its splitter, 240 px to 45% of the
          viewport so the stage keeps the majority — the width is
          `chat.dockWidth`, clamped live) and tiles reflow through the
          existing container queries. The sheet is a modal dialog —
          fixed, over everything — so its place in this row is only a
          mount point. */}
      <div className="mt-6 flex min-h-0 flex-1">
        <div className="relative flex min-h-0 flex-1 flex-col">
          {watched.length > 0 || sharing.shares.length > 0 ? (
            <ShareTiles
              shares={watched}
              nameOf={nameOf}
              tilePrefs={tilePrefs}
              selfStreams={sharing.shares}
              onStopShare={onStopShare}
            />
          ) : (
            <div className="m-auto text-center">
              <h1 className="flex items-center justify-center gap-3 text-xl font-semibold">
                <span className="size-2.5 animate-pulse rounded-full bg-primary" />
                {t("room.waiting.title")}
              </h1>
              <p className="mt-3 text-neutral-400">{t("room.waiting.body")}</p>
            </div>
          )}
        </div>

        {chat.isOpen && (hasDock ? <ChatDock chat={chat} /> : <ChatSheet chat={chat} />)}
      </div>
    </div>
  );
}
