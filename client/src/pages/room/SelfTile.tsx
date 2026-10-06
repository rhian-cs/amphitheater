import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

/**
 * Your own share rendered like any other tile (D5 review round 2):
 * full slot, same shell — but wearing a translucent veil with a
 * "Your Stream" label, because the point of the preview is knowing
 * what everyone SEES, not watching your own screen. Hover lifts the
 * veil to check the real thing. No controls: it's a mirror, not a
 * watch target (mute/volume on yourself are meaningless).
 */
export function SelfTile({ stream }: { stream: MediaStream }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { t } = useTranslation();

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
        aria-label={t("room.live.share.previewLabel")}
        className="h-full w-full object-contain"
      />

      {/* The veil: 50% black, white label, gone on hover. The label
          scales with the CARD (container-query width), not the page —
          full-stage tile or tiny strip slot, it stays one line and
          proportional. */}
      <div className="absolute inset-0 flex items-center justify-center overflow-hidden bg-black/50 transition-opacity group-hover:opacity-0">
        <span className="truncate whitespace-nowrap px-4 text-[6cqw] font-semibold tracking-wide text-white">
          {t("room.live.share.yourStream")}
        </span>
      </div>
    </div>
  );
}
