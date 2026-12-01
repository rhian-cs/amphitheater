import { useTranslation } from "react-i18next";
import { LoaderCircle, MonitorUp, Square } from "lucide-react";
import type { ShareErrorCode } from "../../media/shareClient";
import type { ScreenShareState } from "../../media/useScreenShares";

/** Share failure codes → copy keys: codes at the logic layer, prose at render.
 *
 * The media codes are absent BY TYPE — the hook lands it in idle
 * before it could ever render. Fatal room error codes reuse the
 * ended copy — if one of those fails a share, the session is ending
 * too and the same prose is the truth. (D4: the FAILED LINE renders
 * beside the header in RoomStatus; this map is the shared truth.)
 */
export const ERROR_COPY_KEYS = {
  "capture-failed": "room.live.share.errors.capture-failed",
  "unknown-transport": "room.live.share.errors.unknown-transport",
  "unknown-producer": "room.live.share.errors.unknown-producer",
  "already-shared": "room.live.share.errors.already-shared",
  "share-limit-reached": "room.live.share.errors.share-limit-reached",
  "media-failed": "room.live.share.errors.media-failed",
  "connection-lost": "room.live.share.errors.connection-lost",
  "protocol-mismatch": "room.live.ended.protocolMismatch",
  "room-full": "room.live.ended.roomFull",
  "room-not-found": "room.live.ended.roomNotFound",
  "invalid-message": "room.live.ended.invalidMessage",
  "invalid-state": "room.live.ended.invalidState",
  "rate-limited": "room.live.ended.rateLimited",
  "server-restarting": "room.live.ended.serverRestarting",
} as const satisfies Record<
  Exclude<ShareErrorCode, "capture-cancelled">,
  string
>;

/**
 * Presentational: THE share affordance (D4) — one button whose state
 * is the whole story: Share screen → Cancel (while starting) → Stop
 * sharing, plus Try again on failure. The starting button is a
 * working Cancel on purpose: portal flavors can strand a capture,
 * and the escape hatch must always be one click (the spinner says
 * "in flight", the label says what clicking does). Share screen and
 * Try again open the pre-share dialog (quality + app audio);
 * the capture itself starts at the dialog's confirm.
 */
export function ShareControls({
  share,
  onStart,
  onStop,
  onCancel,
}: {
  share: ScreenShareState;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();

  switch (share.phase) {
    case "idle":
      return (
        <button
          type="button"
          onClick={onStart}
          className="flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-neutral-950 leading-4 transition hover:bg-primary-strong"
        >
          <MonitorUp className="size-4" aria-hidden />
          {t("room.live.share.action")}
        </button>
      );
    case "starting":
      return (
        <button
          type="button"
          onClick={onCancel}
          className="flex h-9 items-center gap-2 rounded-lg border border-neutral-700 px-4 text-sm font-medium text-neutral-300 transition hover:border-primary hover:text-primary-strong"
        >
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          {t("room.live.share.cancel")}
        </button>
      );
    case "sharing":
      return (
        <button
          type="button"
          onClick={onStop}
          className="flex h-9 items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-medium text-white transition hover:bg-red-500"
        >
          <Square className="size-4" aria-hidden />
          {t("room.live.share.stop")}
        </button>
      );
    case "failed":
      return (
        <button
          type="button"
          onClick={onStart}
          className="flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-neutral-950 transition hover:bg-primary-strong"
        >
          <MonitorUp className="size-4" aria-hidden />
          {t("room.live.share.retry")}
        </button>
      );
  }
}
