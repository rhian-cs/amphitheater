import { useTranslation } from "react-i18next";
import { LoaderCircle, MonitorUp } from "lucide-react";
import type { ShareErrorCode } from "../../media/shareClient";
import {
  toShareControl,
  type ShareSessionView,
} from "../../media/useScreenShares";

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

const PRIMARY_BUTTON =
  "flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-neutral-950 leading-4 transition hover:bg-primary-strong";

/**
 * Presentational: THE share affordance (D4) — the header's one
 * button, whose state is the whole story: Share your screen → Cancel
 * (while starting) → Share more screens (a stream live; the next
 * start is its own pre-share dialog, so each stream picks its own
 * quality and app audio), plus Try again on failure. Stopping is NOT
 * here: each of the sharer's own tiles carries its Stop button
 * (SelfTile), so one stream can end without the others.
 *
 * The starting button is a working Cancel on purpose: portal flavors
 * can strand a capture, and the escape hatch must always be one
 * click (the spinner says "in flight", the label says what clicking
 * does). At the cap the button is disabled and SAYS so in its label —
 * number-free, no hover needed.
 */
export function ShareControls({
  sharing,
  onStart,
  onCancel,
}: {
  sharing: ShareSessionView;
  onStart: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const control = toShareControl(sharing);

  switch (control.kind) {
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
    case "limit":
      return (
        <button
          type="button"
          disabled
          className="flex h-9 items-center gap-2 rounded-lg border border-neutral-800 px-4 text-sm font-medium text-neutral-500"
        >
          <MonitorUp className="size-4" aria-hidden />
          {t("room.live.share.limit")}
        </button>
      );
    case "failed":
      return (
        <button type="button" onClick={onStart} className={PRIMARY_BUTTON}>
          <MonitorUp className="size-4" aria-hidden />
          {t("room.live.share.retry")}
        </button>
      );
    case "more":
    case "idle":
      return (
        <button type="button" onClick={onStart} className={PRIMARY_BUTTON}>
          <MonitorUp className="size-4" aria-hidden />
          {t(
            control.kind === "more"
              ? "room.live.share.actionMore"
              : "room.live.share.action",
          )}
        </button>
      );
  }
}
