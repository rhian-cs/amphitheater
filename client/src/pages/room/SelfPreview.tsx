import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

/**
 * The sharer's local preview — the captured stream straight into a
 * muted video element (the sharer never hears/sees themselves via the
 * SFU; self-consume doesn't exist server-side).
 */
export function SelfPreview({ stream }: { stream: MediaStream }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const { t } = useTranslation();

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <video
      ref={videoRef}
      muted
      autoPlay
      playsInline
      aria-label={t("room.live.share.previewLabel")}
      className="aspect-video w-full rounded-lg border border-neutral-700 bg-black object-contain"
    />
  );
}
