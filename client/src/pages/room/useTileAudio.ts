import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

/** Unmute target when the user never moved the slider: full volume. */
const DEFAULT_VOLUME = 1;

/**
 * Per-tile audio with ONE source of truth: the volume (0–1). Mute is
 * volume zero — not separate state — so the button and slider can
 * never disagree. Tiles start UNMUTED (maintainer call): where the
 * browser refuses unmuted autoplay — a cold deep-link before any
 * interaction with the site — playback falls back to muted rather
 * than freezing, and the Unmute button (a real gesture) always works.
 * `lastVolumeRef` remembers the last audible position so unmute
 * restores it (100% if the slider was never moved).
 */
export function useTileAudio(videoRef: RefObject<HTMLVideoElement | null>) {
  const [volume, setVolumeState] = useState(DEFAULT_VOLUME);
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
    const video = videoRef.current;

    if (!video) return;

    video.volume = volume;
    video.muted = volume === 0;

    if (!video.paused) return;

    // The element's autoPlay attribute covers srcObject swaps; this
    // call owns the initial start. jsdom's play() returns undefined —
    // hence the cast — and only NotAllowedError (autoplay refused)
    // falls back to muted; aborts from a mid-flight track swap are
    // retried by the next effect run.
    const attempt = video.play() as Promise<void> | undefined;

    attempt?.catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "NotAllowedError") {
        setVolumeState(0);
      }
    });
  }, [videoRef, volume]);

  return { volume, isMuted, toggleMuted, setVolume };
}
