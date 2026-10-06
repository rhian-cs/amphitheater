import { useTranslation } from "react-i18next";
import { MonitorUp, Square } from "lucide-react";
import type { ShareErrorCode } from "../../media/shareClient";
import type { ScreenShareState } from "../../media/useScreenShare";

/** Share failure codes → copy keys: codes at the logic layer, prose at render.
 *
 * The four media codes are absent BY TYPE — the hook lands it in idle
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
  "media-failed": "room.live.share.errors.media-failed",
  "connection-lost": "room.live.share.errors.connection-lost",
  "protocol-mismatch": "room.live.ended.protocolMismatch",
  "room-full": "room.live.ended.roomFull",
  "room-not-found": "room.live.ended.roomNotFound",
  "invalid-message": "room.live.ended.invalidMessage",
  "rate-limited": "room.live.ended.rateLimited",
} as const satisfies Record<
  Exclude<ShareErrorCode, "capture-cancelled">,
  string
>;

/**
 * Presentational: THE share affordance (D4) — one button whose state
 * is the whole story: Share screen → Starting… → Stop sharing, plus
 * Try again on failure. Quality and app-audio pickers moved to the
 * header's popovers; the self-preview renders beside the tiles.
 */
export function ShareControls({
  share,
  onStart,
  onStop,
}: {
  share: ScreenShareState;
  onStart: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();

  switch (share.phase) {
    case "idle":
      return (
        <button
          type="button"
          onClick={onStart}
          className="flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-neutral-950 transition hover:bg-primary-strong"
        >
          <MonitorUp className="size-4" aria-hidden />
          {t("room.live.share.action")}
        </button>
      );
    case "starting":
      return (
        <button
          type="button"
          disabled
          className="flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-neutral-950 opacity-60"
        >
          <MonitorUp className="size-4" aria-hidden />
          {t("room.live.share.starting")}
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
