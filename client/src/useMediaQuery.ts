import { useCallback, useSyncExternalStore } from "react";

/** One MediaQueryList per query for the page's life — getSnapshot runs
 * on every render, and building a fresh list each time would be churn. */
const LISTS = new Map<string, MediaQueryList>();

function mediaList(query: string): MediaQueryList {
  let list = LISTS.get(query);

  if (!list) {
    list = window.matchMedia(query);
    LISTS.set(query, list);
  }

  return list;
}

/**
 * True while the viewport matches the query, live across resizes.
 * The React-sanctioned read of external state (useSyncExternalStore):
 * a crossing re-renders exactly once, when the list fires "change" —
 * no listener bookkeeping for the caller, no stale read in render.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = mediaList(query);

      list.addEventListener("change", onChange);

      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );

  return useSyncExternalStore(subscribe, () => mediaList(query).matches);
}
