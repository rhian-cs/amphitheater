import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

/** Unmute target when the user never moved the slider: full volume. */
const DEFAULT_VOLUME = 1;

/**
 * Per-tile audio with ONE source of truth: the volume (0–1). Mute is
 * volume zero — not separate state — so the button and slider can
 * never disagree. `lastVolumeRef` remembers the last audible position
 * so unmute restores it (100% if the slider was never moved). Audio
 * starts silent on purpose — browsers block unmuted autoplay without
 * a gesture, and surprise screen audio is rude.
 */
export function useTileAudio(videoRef: RefObject<HTMLVideoElement | null>) {
  const [volume, setVolumeState] = useState(0);
  const lastVolumeRef = useRef(DEFAULT_VOLUME);

  const isMuted = volume === 0;

  const toggleMuted = () => {
    setVolumeState(isMuted ? lastVolumeRef.current : 0);
  };

  const setVolume = (next: number) => {
    if (next > 0) lastVolumeRef.current = next;

    setVolumeState(next);
  };

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      videoRef.current.muted = volume === 0;
    }
  }, [videoRef, volume]);

  return { volume, isMuted, toggleMuted, setVolume };
}
