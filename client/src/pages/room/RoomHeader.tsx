import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "lucide-react";
import type { PeerView } from "@amphi/shared/protocol";
import type { ShareProfileId } from "../../media/shareProfile";
import type { ScreenShareState } from "../../media/useScreenShare";
import { currentInstanceOrigin } from "../../instance";
import { Roster } from "./Roster";
import { ShareControls } from "./ShareControls";
import { ShareDialog } from "./ShareDialog";
import type { LayerConnectProps } from "./LayerConnect";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";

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
 * the roster and THE share button on the right. The share button
 * opens the pre-share dialog (quality + desktop app audio) instead
 * of starting cold — the choices ride along at confirm, so they
 * can't be forgotten; mid-share there is no path back in (the
 * button is Stop sharing by then), which is exactly the set-once
 * rule the old header popovers enforced with disabled states.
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
  layer,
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
        <ShareControls
          share={share}
          onStart={() => setShareDialogOpen(true)}
          onStop={onStop}
          onCancel={onCancel}
        />
      </div>

      {shareDialogOpen && (
        <ShareDialog
          profileId={profileId}
          onProfileChange={onProfileChange}
          audio={audio}
          layer={layer}
          onConfirm={() => {
            setShareDialogOpen(false);
            onStart();
          }}
          onCancel={() => setShareDialogOpen(false)}
        />
      )}
    </div>
  );
}
