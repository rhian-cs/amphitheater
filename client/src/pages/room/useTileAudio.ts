import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

/** Unmute target when the user never moved the slider: full volume. */
const DEFAULT_VOLUME = 1;

/** Attenuation at the slider floor, in dB (position 0). −60 dB ≈ silence for screen audio. */
const MAX_ATTENUATION_DB = 60;

/**
 * Slider position (0–1) → element gain (0–1). Ears hear loudness in
 * dB, so mapping position straight to amplitude spends the slider's
 * top half on ~6 dB of perceptible change and crams the rest into
 * the last few pixels — a loud stream had one knob-notch between
 * "still too loud" and mute. Spreading attenuation evenly in dB
 * (every 10 % of travel = 6 dB) gives the whole track the same
 * perceptual precision. Position 0 is exact silence (mute), not the
 * floor's 0.001; position 1 is exact unity.
 */
export function gainFromVolume(position: number): number {
  if (position <= 0) return 0;
  if (position >= 1) return 1;

  return 10 ** ((-MAX_ATTENUATION_DB * (1 - position)) / 20);
}

/**
 * Per-tile audio with ONE source of truth: the slider position
 * (0–1). Mute is position zero — not separate state — so the button
 * and slider can never disagree; the element gain the user hears is
 * `gainFromVolume(position)` above. Tiles start UNMUTED (maintainer
 * call): where the browser refuses unmuted autoplay — a cold
 * deep-link before any interaction with the site — playback falls
 * back to muted rather than freezing, and the Unmute button (a real
 * gesture) always works. `lastVolumeRef` remembers the last audible
 * position so unmute restores it (100 % if the slider was never
 * moved).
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

    video.volume = gainFromVolume(volume);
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
