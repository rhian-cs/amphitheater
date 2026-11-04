/**
 * The Audio Layer's app feed (Task 12 AL2): the picker's data side,
 * kept apart from the wire. Daemon source pushes arrive, get grouped
 * into per-pid apps, and fan out to subscribers; refresh cycles are
 * correlated here (the promise from `nextRefresh` resolves on the
 * next publish — or on `settle`, when the wire dies mid-refresh).
 */

import type { DesktopAudioApp } from "@amphi/shared/appaudio";
import type { LayerSource } from "@amphi/shared/layer";

export type AppFeed = {
  /** The latest grouped list. */
  current(): DesktopAudioApp[];
  /** Live app list; returns an unsubscriber. */
  subscribe(cb: (apps: DesktopAudioApp[]) => void): () => void;
  /** Resolves with the list published next — one refresh cycle. */
  nextRefresh(): Promise<DesktopAudioApp[]>;
  /** A daemon sources push: regroup, fan out, settle any refresh. */
  publish(sources: readonly LayerSource[]): void;
  /** Resolve a hanging refresh with the last list (drop path). */
  settle(): void;
};

export function createAppFeed(): AppFeed {
  let apps: DesktopAudioApp[] = [];
  const subs = new Set<(apps: DesktopAudioApp[]) => void>();
  let pendingRefresh: ((apps: DesktopAudioApp[]) => void) | null = null;

  const fanOut = (): void => {
    subs.forEach((cb) => cb(apps));
    pendingRefresh?.(apps);
    pendingRefresh = null;
  };

  return {
    current: () => apps,

    subscribe(cb) {
      subs.add(cb);
      return () => {
        subs.delete(cb);
      };
    },

    nextRefresh: () =>
      new Promise((resolve) => {
        pendingRefresh = resolve;
      }),

    publish(sources) {
      apps = groupLayerSources(sources);
      fanOut();
    },

    settle: fanOut,
  };
}

/** Daemon sources → the picker's app groups: one app per pid, the
 *  process's source ids collected under it, daemon order kept. */
export function groupLayerSources(
  sources: readonly LayerSource[],
): DesktopAudioApp[] {
  const byPid = new Map<number, DesktopAudioApp>();

  for (const source of sources) {
    const existing = byPid.get(source.pid);
    if (existing) {
      existing.sourceIds.push(source.id);
    } else {
      byPid.set(source.pid, {
        pid: source.pid,
        name: source.name,
        sourceIds: [source.id],
      });
    }
  }

  return [...byPid.values()];
}
