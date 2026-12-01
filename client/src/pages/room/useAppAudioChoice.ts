import { useEffect, useState } from "react";
import type {
  AppAudioBridge,
  DesktopAudioApp,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";
import type { LiveShare } from "../../media/useScreenShares";
import { useStoredValue } from "../../useStoredValue";
import {
  audioAppKey,
  resolveAudioSelection,
  shareAudioStorage,
} from "../../media/shareAudio";

/**
 * The room's per-app audio choice (5c): the live app list off an
 * audio-capable bridge (Task 12: a connected Audio Layer — null
 * means "no picker here"), the persisted checked-app keys, and the
 * Share-time tap selection derived from both. RoomLive owns nothing
 * but the wiring. Since v7 the choice is made against the sharer's
 * LIVE streams: an app one of them already taps is taken — greyed
 * out in the picker, excluded from the next selection — so two
 * streams never tap the same app (doubled audio for viewers, and the
 * feeder's hot path transfers its buffer, so no fan-out either).
 */

export type AppAudioChoice = {
  /** Live app groups; null when no audio-capable bridge. */
  apps: DesktopAudioApp[] | null;
  picked: readonly string[];
  toggleApp: (key: string) => void;
  /** Manual re-enumeration — the picker's Refresh button. */
  refresh: () => void;
  /** What Share passes down; undefined in browsers. */
  selection: DesktopAudioSelection | undefined;
  /** App keys tapped by a live stream (v7) — off the table for the
   *  next one; empty with no bridge or nothing taken. */
  inUse: readonly string[];
};

export function useAppAudioChoice(
  bridge: AppAudioBridge | null,
  liveShares: readonly LiveShare[] = [],
): AppAudioChoice {
  const [liveApps, setLiveApps] = useState<DesktopAudioApp[] | null>(null);
  const [choice, setChoice] = useStoredValue(shareAudioStorage);

  useEffect(() => {
    if (!bridge) return;

    let alive = true;
    // Entering the room re-enumerates (the predecessor's menu-open
    // behavior): streams that existed before the bridge booted are
    // otherwise only caught by change events that never come.
    pull(bridge).then((fresh) => {
      if (alive && fresh) setLiveApps(fresh);
    });
    const off = bridge.onAudioApps(setLiveApps);

    return () => {
      alive = false;
      off();
    };
  }, [bridge]);

  // Presence derives from the bridge identity — a layer connecting
  // mid-room flips the picker on without effect churn; the EMPTY
  // list holds the "enumerating…" seat until the first push/pull.
  const apps = bridge ? (liveApps ?? EMPTY_APPS) : null;

  const toggleApp = (key: string): void =>
    setChoice({
      ...choice,
      picked: choice.picked.includes(key)
        ? choice.picked.filter((k) => k !== key)
        : [...choice.picked, key],
    });

  const refresh = (): void => {
    if (!bridge) return;
    pull(bridge).then((fresh) => {
      if (fresh) setLiveApps(fresh);
    });
  };

  // Without a bridge, browsers share plain (tab/system audio via
  // the browser picker, as ever) — no selection rides along.
  //
  // What's taken: the live streams' selections mapped through the
  // CURRENT app list by source id (a vanished app claims nothing; a
  // churned id falls out the same way — the tap on it is dead too).
  // `mode: "all"` takes everything.
  const inUse = new Set<string>();

  if (apps) {
    const all = liveShares.some((share) => share.audio?.mode === "all");
    const claimed = new Set(
      liveShares.flatMap((share) => share.audio?.ids ?? []),
    );

    for (const app of apps) {
      if (all || app.sourceIds.some((id) => claimed.has(id))) {
        inUse.add(audioAppKey(app));
      }
    }
  }

  const selection =
    apps !== null
      ? resolveAudioSelection(choice.picked, apps, inUse)
      : undefined;

  return {
    apps,
    picked: choice.picked,
    toggleApp,
    refresh,
    selection,
    inUse: [...inUse],
  };
}

/** One snapshot request; null keeps whatever the push channel gave. */
function pull(bridge: AppAudioBridge): Promise<DesktopAudioApp[] | null> {
  return bridge.refreshAudioApps().catch(() => null);
}

/** Stable empty seat while the first enumeration is in flight. */
const EMPTY_APPS: DesktopAudioApp[] = [];
