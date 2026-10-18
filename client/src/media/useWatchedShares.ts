import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type { PeerId, ProducerView } from "@amphi/shared/protocol";
import {
  createWatcher,
  type WatchedShare,
  type WatchTransport,
  type Watcher,
} from "./watchClient";

export type { WatchedShare };

export type WatchedSession = { shares: readonly WatchedShare[] };

/**
 * Bridges room state to the watcher for a mounted room page: every
 * other peer's live producers become consumed tracks, tiles vanish as
 * producers close, and the whole watcher tears down when the session
 * ends (or the page does).
 */
export function useWatchedShares(
  transport: WatchTransport,
  /** This peer's id once joined; undefined before/after keeps the watcher closed. */
  you: PeerId | undefined,
  producers: readonly ProducerView[],
  createWatcherFn: (transport: WatchTransport) => Watcher = createWatcher,
): WatchedSession {
  const watcher = useMemo(
    () => createWatcherFn(transport),
    [transport, createWatcherFn],
  );

  const subscribe = useCallback(
    (onStoreChange: () => void) => watcher.subscribe(onStoreChange),
    [watcher],
  );
  const getShares = useCallback(() => watcher.shares, [watcher]);
  const shares = useSyncExternalStore(subscribe, getShares, getShares);

  // ROOM6: the watcher's recv plumbing (device + transport) is
  // server-identity-bound. A FRESH join after a restart means a new
  // peer id and a dead transport id — consuming on the stale one
  // answers unknown-transport, so an identity change resets the
  // watcher to fresh (close() unwinds consumers AND clears the
  // caches). A resume keeps the id and the plumbing: grace held both.
  const identityRef = useRef<PeerId | undefined>(undefined);

  useEffect(() => {
    if (!you) {
      // Not in the room: nothing to watch, and any consumers from the
      // previous session must not outlive it.
      identityRef.current = undefined;
      watcher.close();

      return;
    }

    if (identityRef.current !== you) {
      identityRef.current = you;
      watcher.close(); // reset plumbing; the loop below re-arms
    }

    // Own producers are skipped: the sharer previews locally, and
    // self-consume is rejected server-side anyway.
    const visible = producers.filter((producer) => producer.peerId !== you);

    for (const producer of visible) void watcher.watch(producer);

    const visibleIds = new Set(visible.map((producer) => producer.producerId));

    for (const producerId of watcher.watched) {
      if (!visibleIds.has(producerId)) watcher.unwatch(producerId);
    }
  }, [you, producers, watcher]);

  // Leaving the page releases every consumer.
  useEffect(() => () => watcher.close(), [watcher]);

  return { shares };
}
