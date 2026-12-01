/**
 * The share's audio choice (5c): what the picker stores and how it
 * becomes a tap selection at Share time. Browsers never see this
 * — the picker only renders with a connected Audio Layer.
 */

import type {
  DesktopAudioApp,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";
import type { StorageDeclaration } from "../storage";

/** Stable identity for a group across source-id churn. */
export function audioAppKey(app: DesktopAudioApp): string {
  // Pids recycle eventually, but within a room session the name of
  // an unknown-pid app is the only stable key there is.
  return app.pid > 0 ? `pid:${app.pid}` : `name:${app.name}`;
}

/**
 * Maps checked apps to a share selection, resolving them against the
 * CURRENT group list — source ids churn as apps restart streams,
 * keys don't. A checked app that vanished taps nothing; nothing
 * checked is no app audio at all (`mode: "none"`). Apps in
 * `taken` (v7: tapped by one of this sharer's live streams) are
 * skipped — two streams never tap the same app — even when checked.
 */
export function resolveAudioSelection(
  picked: readonly string[],
  apps: readonly DesktopAudioApp[],
  taken: ReadonlySet<string> = EMPTY_KEYS,
): DesktopAudioSelection {
  const keys = new Set(picked);
  const ids = apps
    .filter((app) => keys.has(audioAppKey(app)) && !taken.has(audioAppKey(app)))
    .flatMap((app) => app.sourceIds);

  return ids.length > 0 ? { mode: "ids", ids } : { mode: "none" };
}

const EMPTY_KEYS: ReadonlySet<string> = new Set();

export type StoredAudioChoice = {
  /** Checked app keys (audioAppKey), not source ids. */
  picked: string[];
};

/** The persisted choice, on the versioned storage layer. */
export const shareAudioStorage: StorageDeclaration<StoredAudioChoice> = {
  key: "amphi.shareAudio",
  entry: {
    version: 2,
    fallback: { picked: [] },
    // v1 kept a none/all/pick mode beside the picks; the radios are
    // gone, so only a "pick" choice carries its checks forward —
    // none/all have no checkbox equivalent worth guessing at. No v0
    // form ever existed under this key (born v1 on the layer): a bare
    // value is corruption, and the fallback is the answer.
    migrations: [
      (): never => {
        throw new Error("bare amphi.shareAudio predates the storage layer");
      },
      (previous: unknown): unknown => {
        const { mode, picked } = (previous ?? {}) as {
          mode?: unknown;
          picked?: unknown;
        };

        return mode === "pick" && Array.isArray(picked)
          ? { picked }
          : { picked: [] };
      },
    ],
  },
};
