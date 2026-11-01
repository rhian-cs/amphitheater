import { useEffect, useState } from "react";
import type {
  AppAudioBridge,
  DesktopAudioApp,
  DesktopAudioSelection,
} from "@amphi/shared/desktop";
import { desktopBridge } from "../../desktop";
import { useStoredValue } from "../../useStoredValue";
import {
  resolveAudioSelection,
  shareAudioStorage,
  type ShareAudioMode,
} from "../../media/shareAudio";

/**
 * The room's per-app audio choice (5c): the live app list off the
 * desktop bridge (Linux shell only — null means "no picker here"),
 * the persisted choice, and the Share-time tap selection derived
 * from both. RoomLive owns nothing but the wiring.
 */

export type AppAudioChoice = {
  /** Live app groups; null off the Linux desktop shell. */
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

export function useAppAudioChoice(): AppAudioChoice {
  const [apps, setApps] = useState<DesktopAudioApp[] | null>(
    desktopBridge()?.platform === "linux" ? [] : null,
  );
  const [choice, setChoice] = useStoredValue(shareAudioStorage);

  useEffect(() => {
    const bridge = desktopBridge();
    if (!bridge || bridge.platform !== "linux") return;

    let alive = true;
    // Entering the room re-enumerates (the predecessor's menu-open
    // behavior): streams that existed before the shell booted are
    // otherwise only caught by change events that never come.
    pull(bridge).then((fresh) => {
      if (alive && fresh) setApps(fresh);
    });
    const off = bridge.onAudioApps(setApps);

    return () => {
      alive = false;
      off();
    };
  }, []);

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
    pull(desktopBridge()).then((fresh) => {
      if (fresh) setApps(fresh);
    });
  };

  // Browsers share plain (tab/system audio via the browser picker,
  // as ever) — no selection rides along.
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
  bridge: AppAudioBridge | undefined,
): Promise<DesktopAudioApp[] | null> {
  if (!bridge) return Promise.resolve(null);
  return bridge.refreshAudioApps().catch(() => null);
}
