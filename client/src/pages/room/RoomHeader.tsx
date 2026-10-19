import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, Headphones, SlidersHorizontal } from "lucide-react";
import type { PeerView } from "@amphi/shared/protocol";
import type { ShareProfileId } from "../../media/shareProfile";
import type { ScreenShareState } from "../../media/useScreenShare";
import { currentInstanceOrigin } from "../../instance";
import { Popover } from "./Popover";
import { ProfileSelect } from "./ProfileSelect";
import { Roster } from "./Roster";
import {
  ShareAudioPicker,
  type ShareAudioPickerProps,
} from "./ShareAudioPicker";
import { ShareControls } from "./ShareControls";

/** How long the copy button stays a check. */
const COPIED_MS = 1_500;

/** Icon-only: copies the room's full URL — the string friends paste. */
function CopyRoomLinkButton({ roomId }: { roomId: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function onCopy(): void {
    // Browsers are their own instance; the desktop targets its chosen
    // one — the same "own origin" the landing's join parser uses.
    const url = `${currentInstanceOrigin() || window.location.origin}/r/${roomId}`;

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
 * The room's only chrome (D4): identity on the left (Room ID + copy),
 * one popover per set-once concern on the right, and THE share
 * button. The quality and app-audio popovers stay put mid-share —
 * they sit disabled instead of vanishing, so the header (and the
 * current picks) keep their place; the choices apply to the NEXT
 * share, and idle or failed is when changing them is the move
 * (lowering quality before a retry is exactly what a failed share
 * calls for).
 */
export function RoomHeader({
  roomId,
  you,
  isSelfVisitor,
  peers,
  share,
  profileId,
  onProfileChange,
  onStart,
  onStop,
  onCancel,
  audio,
}: {
  roomId: string;
  you: string;
  /** The server's verdict on this join (audit L3) — the roster's self tag. */
  isSelfVisitor: boolean;
  peers: PeerView[];
  share: ScreenShareState;
  profileId: ShareProfileId;
  onProfileChange: (id: ShareProfileId) => void;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
  /** The desktop shell's per-app audio choice (5c); apps null hides it. */
  audio?: ShareAudioPickerProps;
}) {
  const { t } = useTranslation();
  const canPick = share.phase === "idle" || share.phase === "failed";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-1.5 font-mono text-sm text-neutral-500">
        <span>{t("room.live.idLabel")}</span>
        <span className="text-neutral-200">{roomId}</span>
        <CopyRoomLinkButton roomId={roomId} />
      </p>

      <div className="flex items-center gap-2">
        <Roster you={you} isSelfVisitor={isSelfVisitor} peers={peers} />
        <Popover
          label={t("room.live.share.profileLabel")}
          disabled={!canPick}
          buttonContent={
            <>
              <SlidersHorizontal className="size-4" aria-hidden />
              <span className="tabular-nums">
                {profileId.replace("p", "·")}
              </span>
            </>
          }
          panelClassName="w-72"
        >
          <ProfileSelect profileId={profileId} onChange={onProfileChange} />
        </Popover>
        {audio && audio.apps !== null && (
          <Popover
            label={t("room.live.share.audio.legend")}
            disabled={!canPick}
            buttonContent={<Headphones className="size-4" aria-hidden />}
            panelClassName="w-72"
          >
            <ShareAudioPicker {...audio} />
          </Popover>
        )}
        <ShareControls
          share={share}
          onStart={onStart}
          onStop={onStop}
          onCancel={onCancel}
        />
      </div>
    </div>
  );
}
