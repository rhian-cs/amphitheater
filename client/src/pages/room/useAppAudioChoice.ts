import { useEffect, useState } from "react";
import type {
  AppAudioBridge,
  DesktopAudioApp,
  DesktopAudioSelection,
} from "@amphi/shared/desktop";
import { useStoredValue } from "../../useStoredValue";
import {
  resolveAudioSelection,
  shareAudioStorage,
  type ShareAudioMode,
} from "../../media/shareAudio";

/**
 * The room's per-app audio choice (5c): the live app list off an
 * audio-capable bridge (Task 12: the Linux shell or a connected
 * Audio Layer — null means "no picker here"), the persisted choice,
 * and the Share-time tap selection derived from both. RoomLive
 * owns nothing but the wiring.
 */

export type AppAudioChoice = {
  /** Live app groups; null when no audio-capable bridge. */
  apps: DesktopAudioApp[] | null;
  mode: ShareAudioMode;
  picked: readonly string[];
  setMode: (mode: ShareAudioMode) => void;
  toggleApp: (key: string) => void;
  /** Manual re-enumeration — the picker's Refresh button. */
  refresh: () => void;
  /** What Share passes down; undefined in browsers. */
  selection: DesktopAudioSelection | undefined;
};

export function useAppAudioChoice(
  bridge: AppAudioBridge | null,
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

  const setMode = (mode: ShareAudioMode): void =>
    setChoice({ ...choice, mode });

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
  const selection =
    apps !== null
      ? resolveAudioSelection(choice.mode, choice.picked, apps)
      : undefined;

  return {
    apps,
    mode: choice.mode,
    picked: choice.picked,
    setMode,
    toggleApp,
    refresh,
    selection,
  };
}

/** One snapshot request; null keeps whatever the push channel gave. */
function pull(
  bridge: AppAudioBridge,
): Promise<DesktopAudioApp[] | null> {
  return bridge.refreshAudioApps().catch(() => null);
}

/** Stable empty seat while the first enumeration is in flight. */
const EMPTY_APPS: DesktopAudioApp[] = [];
