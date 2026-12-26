import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { CameraCaptureErrorCode } from "../../media/cameraCapture";
import type { CameraPreviewStatus } from "../../media/useCameraPreview";

/** Dead-end codes → copy keys: codes at the logic layer, prose at
 *  render (the ERROR_COPY_KEYS pattern). Every refusal has a line. */
const DEAD_END_KEYS = {
  denied: "room.live.share.camera.denied",
  "no-camera": "room.live.share.camera.noCamera",
  failed: "room.live.share.camera.failed",
  unsupported: "room.live.share.camera.unsupported",
} as const satisfies Record<CameraCaptureErrorCode, string>;

/**
 * The pre-share dialog's webcam tab (WC3): what the camera holder
 * has, shown as-is. Presentational — the dialog owns the camera
 * (`useCameraPreview`) and this only reads it: the requesting line
 * while the prompt stands, the live preview once the stream is in,
 * and a state line with Try again on every dead end (denied,
 * no-camera, failed, unsupported). The footer buttons — Start
 * sharing, Cancel — stay in the dialog.
 *
 * The preview is MIRRORED (D5, ruled 2026-12-26): a self-view reads
 * naturally that way, and it is the view the own camera tile keeps
 * (D5b), so nothing flips when the share starts. The transform sits
 * on the `<video>` element alone — never a wrapper, whose text would
 * render backwards. Viewers see real frames; the mirror is local CSS.
 *
 * The state line is a `role="status"` region (the ReconnectBanner
 * precedent): a refusal is announced, and Try again follows it in
 * reading order.
 */
export function WebcamPanel({
  status,
  stream,
  onRetry,
}: {
  status: CameraPreviewStatus;
  /** The live stream — the holder keeps it null unless "ready". */
  stream: MediaStream | null;
  /** Asks again — a click, so the gesture is live (never an effect). */
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  // "idle" never shows on this tab — activating it requests at once —
  // but it is in the type, so it reads as asking rather than crash.
  if (status === "idle" || status === "requesting") {
    return (
      <p role="status" className="text-sm text-neutral-400">
        {t("room.live.share.camera.requesting")}
      </p>
    );
  }

  // The holder keeps the stream non-null exactly while "ready".
  if (status === "ready") {
    return (
      <div className="aspect-video overflow-hidden rounded-md bg-black">
        <video
          ref={videoRef}
          muted
          autoPlay
          playsInline
          aria-label={t("room.live.share.cameraPreviewLabel")}
          className="h-full w-full object-contain -scale-x-100"
        />
      </div>
    );
  }

  return (
    <div
      role="status"
      className="rounded-md border border-neutral-800 bg-neutral-950/60 px-3.5 py-3 text-sm text-neutral-300"
    >
      <p>{t(DEAD_END_KEYS[status])}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 transition hover:border-primary hover:text-primary-strong"
      >
        {t("room.live.share.camera.retry")}
      </button>
    </div>
  );
}
