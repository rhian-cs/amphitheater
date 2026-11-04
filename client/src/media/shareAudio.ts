/**
 * The share's audio choice (5c): what the desktop picker stores and
 * how it becomes a tap selection at Share time. Browsers never see
 * this — the picker only renders in the Linux desktop shell.
 */

import type {
  DesktopAudioApp,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";
import type { StorageDeclaration } from "../storage";

/** The picker's three answers, in order. */
export type ShareAudioMode = "none" | "all" | "pick";

/** Stable identity for a group across source-id churn. */
export function audioAppKey(app: DesktopAudioApp): string {
  // Pids recycle eventually, but within a room session the name of
  // an unknown-pid app is the only stable key there is.
  return app.pid > 0 ? `pid:${app.pid}` : `name:${app.name}`;
}

/**
 * Maps the picker's choice to a share selection, resolving checked
 * apps against the CURRENT group list — source ids churn as apps
 * restart streams, keys don't. A picked app that vanished taps
 * nothing; "pick" with nothing left is exactly `ids: []`.
 */
export function resolveAudioSelection(
  mode: ShareAudioMode,
  picked: readonly string[],
  apps: readonly DesktopAudioApp[],
): DesktopAudioSelection {
  if (mode !== "pick") return { mode };
  const keys = new Set(picked);
  const ids = apps
    .filter((app) => keys.has(audioAppKey(app)))
    .flatMap((app) => app.sourceIds);
  return { mode: "ids", ids };
}

export type StoredAudioChoice = {
  mode: ShareAudioMode;
  /** Checked app keys (audioAppKey), not source ids. */
  picked: string[];
};

/** The persisted choice, on the versioned storage layer. */
export const shareAudioStorage: StorageDeclaration<StoredAudioChoice> = {
  key: "amphi.shareAudio",
  entry: {
    version: 1,
    fallback: { mode: "none", picked: [] },
  },
};
