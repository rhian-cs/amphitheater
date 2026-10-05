import { useEffect, useState } from "react";
import type { RefObject } from "react";

/**
 * Per-tile audio: mute toggle + volume, applied straight to the video
 * element. Audio starts MUTED on purpose — browsers block unmuted
 * autoplay without a gesture, and surprise screen audio is rude.
 */
export function useTileAudio(videoRef: RefObject<HTMLVideoElement | null>) {
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
      videoRef.current.volume = volume;
    }
  }, [videoRef, muted, volume]);

  return { muted, volume, setMuted, setVolume };
}
