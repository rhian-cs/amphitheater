import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Square } from "lucide-react";
import type { ShareSource } from "../../media/useScreenShares";

/**
 * Your own share rendered like any other tile (D5 review round 2):
 * full slot, same shell — but wearing a translucent veil with a
 * "Your Stream" label, because the point of the preview is knowing
 * what everyone SEES, not watching your own screen. Hover — or
 * keyboard focus reaching the Stop button — lifts the veil to check
 * the real thing. No other controls: it's a mirror, not a watch
 * target (mute/volume on yourself are meaningless).
 *
 * Stopping lives here, not in the header (v7): a sharer may run
 * several streams, and each ends on its own. The Stop button is
 * top-right and ALWAYS visible at every breakpoint — stopping is the
 * primary action of an own tile, never hover-only (AGENTS rule 10).
 * With several own tiles the label takes an ordinal ("Your Stream ·
 * 2") so the tiles read apart; the Stop button's name carries it too.
 *
 * A camera stream (WC2) wears "Your Camera" instead — a screen and a
 * camera at once read apart — and is MIRRORED (ruled 2026-12-26,
 * D5 + D5b): the usual self-view, so the view approved in the dialog's
 * preview is the view kept here and nothing flips when the share
 * starts. The transform sits on the `<video>` alone; the veil's text
 * and the Stop button are outside it and never flip. Viewers are
 * unaffected — it is local CSS, and the wire carries real frames.
 */
export function SelfTile({
  stream,
  source = "screen",
  onStop,
  ordinal,
  total = 1,
}: {
  stream: MediaStream;
  /** What this stream is a capture of — the screen (default) or the
   *  camera. The label and the mirror follow it (WC2). */
  source?: ShareSource;
  /** Ends THIS stream; omit for a bare mirror (no button). */
  onStop?: () => void;
  /** Position among this sharer's own tiles, 1-based — only shown
   * when there are several. */
  ordinal?: number;
  total?: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { t } = useTranslation();
  const several = total > 1 && ordinal !== undefined;
  const camera = source === "camera";
  const label = several
    ? t(
        camera
          ? "room.live.share.yourCameraOrdinal"
          : "room.live.share.yourStreamOrdinal",
        { n: ordinal },
      )
    : t(camera ? "room.live.share.yourCamera" : "room.live.share.yourStream");

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="@container group relative h-full w-full overflow-hidden rounded-lg border border-primary/50 bg-black">
      <video
        ref={videoRef}
        muted
        autoPlay
        playsInline
        aria-label={t(
          camera
            ? "room.live.share.cameraPreviewLabel"
            : "room.live.share.previewLabel",
        )}
        className={
          camera
            ? "h-full w-full object-contain -scale-x-100"
            : "h-full w-full object-contain"
        }
      />

      {/* The veil: 50% black, white label, gone on hover and on
          focus-within (the Stop button is the focusable thing). The
          label scales with the CARD (container-query width), not the
          page — full-stage tile or tiny strip slot, it stays one line
          and proportional. */}
      <div className="absolute inset-0 flex items-center justify-center overflow-hidden bg-black/50 transition-opacity group-hover:opacity-0 group-focus-within:opacity-0">
        <span className="truncate whitespace-nowrap px-4 text-[6cqw] font-semibold tracking-wide text-white">
          {label}
        </span>
      </div>

      {/* Outside the veil, so it stays put while the veil lifts. */}
      {onStop && (
        <div className="absolute top-2 right-2">
          <button
            type="button"
            onClick={onStop}
            aria-label={
              several
                ? t("room.live.share.stopOrdinal", { n: ordinal })
                : t("room.live.share.stop")
            }
            title={t("room.live.share.stop")}
            className="flex size-8 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur-sm transition hover:bg-red-600"
          >
            <Square className="size-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
