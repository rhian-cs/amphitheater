import { useEffect, useState } from "react";
import type { RefObject } from "react";

/** Fullscreen for a tile — on its container, so the caption bar comes along. */
export function useTileFullscreen(boxRef: RefObject<HTMLDivElement | null>) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const sync = () =>
      setIsFullscreen(document.fullscreenElement === boxRef.current);

    document.addEventListener("fullscreenchange", sync);

    return () => document.removeEventListener("fullscreenchange", sync);
  }, [boxRef]);

  async function toggle(): Promise<void> {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await boxRef.current?.requestFullscreen();
      }
    } catch {
      // Denied (iframe policy, vendor quirk) — the tile just stays put.
    }
  }

  return { isFullscreen, toggle };
}
