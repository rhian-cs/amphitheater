import { useSyncExternalStore } from "react";

function subscribe(onResize: () => void) {
  window.addEventListener("resize", onResize);

  return () => window.removeEventListener("resize", onResize);
}

/**
 * The viewport's width, live — re-rendered on `resize`. For layout
 * maths that must agree between the DOM and what a screen reader is
 * told: the chat dock's width is clamped against it in render
 * (CHAT6), where reading `window.innerWidth` once would go stale.
 */
export function useViewportWidth(): number {
  return useSyncExternalStore(subscribe, () => window.innerWidth);
}
