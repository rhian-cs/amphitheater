import { useEffect } from "react";
import type { RefObject } from "react";
import type { WatchedShare } from "../../media/watchClient";

/**
 * jsdom has no MediaStream constructor; tests render tiles without a
 * real stream, and real browsers always take the first branch.
 */
function toStream(tracks: MediaStreamTrack[]): MediaStream | undefined {
  return typeof MediaStream === "function"
    ? new MediaStream(tracks)
    : undefined;
}

/**
 * Attaches a watched share's tracks (video plus any screen audio) to
 * the tile's <video> as one stream — both kinds ride the same element.
 */
export function useShareVideo(
  videoRef: RefObject<HTMLVideoElement | null>,
  share: WatchedShare,
): void {
  useEffect(() => {
    const tracks = [share.video, share.audio].filter(
      (track): track is MediaStreamTrack => track !== undefined,
    );

    if (videoRef.current) {
      videoRef.current.srcObject = toStream(tracks) ?? null;
    }
    // Tracks arrive as each consumer lands, so this re-runs per change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share.video, share.audio]);
}
