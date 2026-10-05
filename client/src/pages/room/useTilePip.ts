import { useEffect, useState } from "react";
import type { RefObject } from "react";

/**
 * Picture-in-picture for a tile. `canPip` gates the button: Firefox
 * ships picture-in-picture as a BROWSER overlay, not this JS API —
 * hide our button wherever the API is missing instead of showing a
 * dead one (Firefox users keep the browser's own PiP affordance).
 */
export function useTilePip(videoRef: RefObject<HTMLVideoElement | null>) {
  const [isPip, setIsPip] = useState(false);

  const canPip =
    document.pictureInPictureEnabled === true &&
    "requestPictureInPicture" in HTMLVideoElement.prototype;

  // Mirror the browser's picture-in-picture state onto the button,
  // the same way fullscreenchange mirrors fullscreen.
  useEffect(() => {
    const video = videoRef.current;

    if (!video) return;

    const enter = () => setIsPip(true);
    const leave = () => setIsPip(false);

    video.addEventListener("enterpictureinpicture", enter);
    video.addEventListener("leavepictureinpicture", leave);

    return () => {
      video.removeEventListener("enterpictureinpicture", enter);
      video.removeEventListener("leavepictureinpicture", leave);
    };
  }, [videoRef]);

  async function toggle(): Promise<void> {
    const video = videoRef.current;

    if (!video) return;

    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Denied (policy, vendor quirk) — the video stays in its tile.
    }
  }

  return { canPip, isPip, toggle };
}
