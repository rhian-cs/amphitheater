import { useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";
import {
  effectiveTileVolume,
  gainFromVolume,
  type TilePrefs,
} from "./tilePrefs";

export { gainFromVolume };

/**
 * Binds one tile's `<video>` element to its lifted audio preferences
 * (mute + slider position) and owns the initial playback kick.
 *
 * Volume and mute are applied in `useLayoutEffect` so they land BEFORE
 * `useShareVideo`'s `useEffect` attaches `srcObject` — remounting an
 * already-muted or lowered tile (pin/unpin) never blips unmuted audio.
 * Playback runs in `useEffect` (after `srcObject` is attached); where
 * the browser refuses unmuted autoplay (a cold deep-link before any
 * gesture), `NotAllowedError` falls back to muted via
 * `onAutoplayBlocked` instead of freezing, guarded against unmount so
 * a late rejection never clobbers lifted state.
 */
export function useTileAudio(
  videoRef: RefObject<HTMLVideoElement | null>,
  prefs: Pick<TilePrefs, "isMuted" | "volume">,
  onAutoplayBlocked: () => void,
): { volume: number; isMuted: boolean } {
  const { isMuted } = prefs;
  const volume = effectiveTileVolume(prefs);

  // Latest callback in a ref so inline arrows from the parent never
  // churn the playback effect when another tile's state changes.
  const onAutoplayBlockedRef = useRef(onAutoplayBlocked);

  useLayoutEffect(() => {
    onAutoplayBlockedRef.current = onAutoplayBlocked;
  }, [onAutoplayBlocked]);

  useLayoutEffect(() => {
    const video = videoRef.current;

    if (!video) return;

    video.volume = gainFromVolume(volume);
    video.muted = isMuted;
  }, [videoRef, volume, isMuted]);

  useEffect(() => {
    const video = videoRef.current;

    if (!video || !video.paused) return;

    let isCancelled = false;

    // The element's autoPlay attribute covers srcObject swaps; this
    // call owns the initial start. jsdom's play() returns undefined —
    // hence the cast — and only NotAllowedError (autoplay refused)
    // falls back to muted; aborts from a mid-flight track swap are
    // retried by the next effect run.
    const attempt = video.play() as Promise<void> | undefined;

    attempt?.catch((error: unknown) => {
      if (
        !isCancelled &&
        error instanceof DOMException &&
        error.name === "NotAllowedError"
      ) {
        onAutoplayBlockedRef.current();
      }
    });

    return () => {
      isCancelled = true;
    };
  }, [videoRef, volume, isMuted]);

  return { volume, isMuted };
}
