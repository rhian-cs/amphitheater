import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, MessageSquare } from "lucide-react";
import type { PeerView } from "@amphi/shared/protocol";
import type { ShareProfileId } from "../../media/shareProfile";
import type { ShareSessionView } from "../../media/useScreenShares";
import { Roster } from "./Roster";
import { POPOVER_BUTTON_CLASS } from "./Popover";
import { ShareControls } from "./ShareControls";
import { ShareDialog, type ShareIntent } from "./ShareDialog";
import type { LayerConnectProps } from "./LayerConnect";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";
import type { RoomChat } from "./useRoomChat";

/** How long the copy button stays a check. */
const COPIED_MS = 1_500;

/** Past this, the badge stops counting — the accessible name still does. */
const UNREAD_BADGE_CAP = 99;

/** Icon-only: copies the room's full URL — the string friends paste. */
function CopyRoomLinkButton({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function onCopy(): void {
    // This instance's own origin — the same "own origin" the
    // landing's join parser uses.
    const url = `${window.location.origin}/r/${roomId}`;

    void navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={t("room.live.copyLink")}
      title={t("room.live.copyLink")}
      className="rounded p-1 text-neutral-500 transition hover:bg-neutral-800 hover:text-neutral-200"
    >
      {copied ? (
        <Check className="size-4 text-primary-strong" aria-hidden />
      ) : (
        <Copy className="size-4" aria-hidden />
      )}
    </button>
  );
}

/**
 * The chat toggle (task 13): the roster button's look, beside the
 * roster. Open state is the owner's (`aria-expanded` mirrors it); while
 * closed, a red badge counts the unseen — capped at 99+ on the badge,
 * exact in the button's name, which says "Chat — N unread" so a
 * screen reader hears the truth (the badge itself is decorative).
 */
function ChatButton({ chat }: { chat: RoomChat }) {
  const { t } = useTranslation();
  const unread = chat.unseenCount;

  return (
    <button
      type="button"
      onClick={chat.toggle}
      aria-expanded={chat.isOpen}
      aria-label={
        unread > 0
          ? t("room.live.chat.unread", { count: unread })
          : t("room.live.chat.label")
      }
      title={t("room.live.chat.label")}
      className={`${POPOVER_BUTTON_CLASS} relative`}
    >
      <MessageSquare className="size-4" aria-hidden />
      {unread > 0 && (
        <span
          aria-hidden
          className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white tabular-nums"
        >
          {unread > UNREAD_BADGE_CAP ? `${UNREAD_BADGE_CAP}+` : unread}
        </span>
      )}
    </button>
  );
}

/**
 * The room's only chrome (D4): identity on the left (Room ID + copy),
 * the roster, the chat toggle and THE share button on the right. The
 * share button reads Start sharing with or without a stream live (D2,
 * ruled 2026-12-26) and opens the pre-share dialog — where a screen
 * or a webcam is chosen (WC3), with the screen's quality and app
 * audio — instead of starting cold; the choices ride along at
 * confirm, so they can't be forgotten. Every start opens it afresh
 * (v7), so the next stream picks its own. Stopping is per tile
 * (SelfTile), so nothing here ends a stream. The dialog's confirm
 * arrives as a ShareIntent — a screen to pick, or a camera stream the
 * dialog already holds — and passes straight up to RoomLive, which
 * owns the start.
 */
export function RoomHeader({
  roomId,
  you,
  isSelfVisitor,
  peers,
  chat,
  sharing,
  profileId,
  onProfileChange,
  onStart,
  onCancel,
  audio,
  layer,
}: {
  roomId: string;
  you: string;
  /** The server's verdict on this join (audit L3) — the roster's self tag. */
  isSelfVisitor: boolean;
  peers: PeerView[];
  chat: RoomChat;
  sharing: ShareSessionView;
  profileId: ShareProfileId;
  onProfileChange: (id: ShareProfileId) => void;
  onStart: (intent: ShareIntent) => void;
  onCancel: () => void;
  /** The connected bridge's per-app audio choice; apps null means no bridge yet. */
  audio?: ShareAudioPickerProps;
  /** The Audio Layer offer when no bridge is connected (Task 12). */
  layer?: LayerConnectProps;
}) {
  const { t } = useTranslation();
  const [shareDialogOpen, setShareDialogOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-1.5 font-mono text-sm text-neutral-500">
        <span>{t("room.live.idLabel")}</span>
        <span className="text-neutral-200">{roomId}</span>
        <CopyRoomLinkButton roomId={roomId} />
      </p>

      <div className="flex items-center gap-2">
        <Roster you={you} isSelfVisitor={isSelfVisitor} peers={peers} />
        <ChatButton chat={chat} />
        <ShareControls
          sharing={sharing}
          onStart={() => setShareDialogOpen(true)}
          onCancel={onCancel}
        />
      </div>

      {shareDialogOpen && (
        <ShareDialog
          profileId={profileId}
          onProfileChange={onProfileChange}
          audio={audio}
          layer={layer}
          onConfirm={(intent) => {
            setShareDialogOpen(false);
            onStart(intent);
          }}
          onCancel={() => setShareDialogOpen(false)}
        />
      )}
    </div>
  );
}
