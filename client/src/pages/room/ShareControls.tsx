import { useTranslation } from "react-i18next";
import type { ShareErrorCode } from "../../media/shareClient";
import type { ShareProfileId } from "../../media/shareProfile";
import type { ScreenShareState } from "../../media/useScreenShare";
import { ProfileSelect } from "./ProfileSelect";
import { SelfPreview } from "./SelfPreview";
import { ShareAudioPicker } from "./ShareAudioPicker";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";

/** Share failure codes → copy keys: codes at the logic layer, prose at render.
 *
 * `capture-cancelled` is absent BY TYPE — the hook lands it in idle
 * before it could ever render. Fatal room error codes reuse the
 * ended copy — if one of those fails a share, the session is ending
 * too and the same prose is the truth.
 */
const ERROR_COPY_KEYS = {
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

/** Presentational: the share affordance in each of its phases. */
export function ShareControls({
  share,
  profileId,
  onProfileChange,
  onStart,
  onStop,
  audio,
}: {
  share: ScreenShareState;
  /** Selected share profile — the picker hides once sharing. */
  profileId: ShareProfileId;
  onProfileChange: (id: ShareProfileId) => void;
  onStart: () => void;
  onStop: () => void;
  /** The desktop shell's per-app audio choice; apps null hides it. */
  audio?: ShareAudioPickerProps;
}) {
  const { t } = useTranslation();
  const audioPicker =
    audio && audio.apps !== null ? <ShareAudioPicker {...audio} /> : null;

  switch (share.phase) {
    case "idle":
      return (
        <div className="flex flex-col items-center gap-3">
          {audioPicker}
          <div className="flex items-center justify-center gap-3">
            <ProfileSelect profileId={profileId} onChange={onProfileChange} />
            <button
              type="button"
              onClick={onStart}
              className="rounded-lg bg-primary px-4 py-2 font-medium text-neutral-950 transition hover:bg-primary-strong"
            >
              {t("room.live.share.action")}
            </button>
          </div>
        </div>
      );
    case "starting":
      return (
        <button
          type="button"
          disabled
          className="rounded-lg bg-primary px-4 py-2 font-medium text-neutral-950 opacity-60"
        >
          {t("room.live.share.starting")}
        </button>
      );
    case "sharing":
      return (
        <div className="space-y-3">
          <p className="flex items-center justify-center gap-2 text-sm text-neutral-300">
            <span className="size-2.5 animate-pulse rounded-full bg-red-500" />
            {t("room.live.share.youAre")}
          </p>
          <SelfPreview stream={share.stream} />
          <button
            type="button"
            onClick={onStop}
            className="rounded-lg bg-red-600 px-4 py-2 font-medium text-white hover:bg-red-500"
          >
            {t("room.live.share.stop")}
          </button>
        </div>
      );
    case "failed":
      return (
        <div className="space-y-3">
          <p role="alert" className="text-red-400">
            {t(ERROR_COPY_KEYS[share.code])}
          </p>
          {/* Retry keeps the pickers: lowering quality or changing
              the audio choice before trying again is exactly the move
              a failed share calls for. */}
          {audioPicker}
          <div className="flex items-center justify-center gap-3">
            <ProfileSelect profileId={profileId} onChange={onProfileChange} />
            <button
              type="button"
              onClick={onStart}
              className="rounded-lg bg-primary px-4 py-2 font-medium text-neutral-950 transition hover:bg-primary-strong"
            >
              {t("room.live.share.retry")}
            </button>
          </div>
        </div>
      );
  }
}
