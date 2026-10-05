import type { StorageDeclaration } from "../storage";

/**
 * Share profiles (4d slice 2): the quality presets a sharer picks
 * before starting. One table at the logic layer — constraints for the
 * capture, a bitrate cap for the producer — with names/copy supplied
 * at render via i18n. All values are ideals, not exacts: the browser
 * and the source may have other ideas, and mediasoup adapts.
 *
 * Bitrates scale with the user-approved grid (1440p30=5 Mbps,
 * 1080p30=2.5 Mbps, 720p60=2 Mbps); 1440p60, 1080p60 and 720p30
 * interpolate from those anchors.
 */

export type ShareProfileId =
  "1440p60" | "1440p30" | "1080p60" | "1080p30" | "720p60" | "720p30";

export type ShareProfile = {
  id: ShareProfileId;
  /** Video constraints handed to getDisplayMedia. */
  capture: {
    width: { ideal: number };
    height: { ideal: number };
    frameRate: { ideal: number };
  };
  /**
   * Send-side encoding cap, bits per second (mediasoup
   * encodings.maxBitrate). The server never enforces this — it is
   * the sharer's upload promise to the room.
   */
  maxBitrate: number;
};

export const SHARE_PROFILES: Readonly<Record<ShareProfileId, ShareProfile>> = {
  "1440p60": {
    id: "1440p60",
    capture: {
      width: { ideal: 2560 },
      height: { ideal: 1440 },
      frameRate: { ideal: 60 },
    },
    maxBitrate: 8_000_000,
  },
  "1440p30": {
    id: "1440p30",
    capture: {
      width: { ideal: 2560 },
      height: { ideal: 1440 },
      frameRate: { ideal: 30 },
    },
    maxBitrate: 5_000_000,
  },
  "1080p60": {
    id: "1080p60",
    capture: {
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 60 },
    },
    maxBitrate: 4_000_000,
  },
  "1080p30": {
    id: "1080p30",
    capture: {
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
    },
    maxBitrate: 2_500_000,
  },
  "720p60": {
    id: "720p60",
    capture: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 60 },
    },
    maxBitrate: 2_000_000,
  },
  "720p30": {
    id: "720p30",
    capture: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
    },
    maxBitrate: 1_200_000,
  },
};

/** The order the picker shows; default is "balanced" 1080p30. */
export const SHARE_PROFILE_IDS: readonly ShareProfileId[] = [
  "1440p60",
  "1440p30",
  "1080p60",
  "1080p30",
  "720p60",
  "720p30",
];

export const DEFAULT_SHARE_PROFILE_ID: ShareProfileId = "1080p30";

export function isShareProfileId(value: unknown): value is ShareProfileId {
  return (
    typeof value === "string" &&
    Object.hasOwn(SHARE_PROFILES, value as ShareProfileId)
  );
}

/**
 * What the sharer's screen is, in physical pixels — CSS dimensions
 * lie under display scaling (a 1080p panel at 150% reports 1280 CSS
 * px), so dimensions are scaled by devicePixelRatio first. Only the
 * "best quality" annotation on 1080p60 consumes this; presets are
 * never disabled (user call: let people pick what they want). The
 * screen here is the window's current display — a heuristic, since
 * the picker can't tell us WHICH screen the user will share until
 * after capture.
 */
export function screenCapability(
  screen: {
    width: number;
    height: number;
    devicePixelRatio: number;
  } = {
    width: window.screen.width,
    height: window.screen.height,
    devicePixelRatio: window.devicePixelRatio,
  },
): { above1080p: boolean; exactly1080p: boolean } {
  const width = Math.round(screen.width * screen.devicePixelRatio);
  const height = Math.round(screen.height * screen.devicePixelRatio);

  // Ultrawide counts: more pixels than 1080p is more pixels.
  const above1080p = width > 1920 || height > 1080;
  const exactly1080p = !above1080p && (width >= 1920 || height >= 1080);

  return { above1080p, exactly1080p };
}

/** The first cut of profiles (never released) — v1 stored ids. */
const LEGACY_PROFILE_IDS: Readonly<Record<string, ShareProfileId>> = {
  balanced: "1080p30",
  sharp: "1440p30",
  motion: "720p60",
};

/** v0/v1 values → current ids; anything else is unusable. */
function toCurrentProfileId(raw: unknown): ShareProfileId {
  if (typeof raw === "string") {
    if (isShareProfileId(raw)) return raw;

    const mapped = LEGACY_PROFILE_IDS[raw];

    if (mapped) return mapped;
  }

  throw new Error(`stored share profile is invalid: ${String(raw)}`);
}

/**
 * The persisted quality choice, on the versioned storage layer.
 * v0 was a bare legacy id, v1 an envelope around one; v2 is the
 * resolution-based id set. Both migrations fold legacy ids into
 * their current equivalents (balanced→1080p30, sharp→1440p30,
 * motion→720p60) — a real chain, exercised for real.
 */
export const shareProfileStorage: StorageDeclaration<ShareProfileId> = {
  key: "amphi.shareProfile",
  entry: {
    version: 2,
    fallback: DEFAULT_SHARE_PROFILE_ID,
    migrations: [toCurrentProfileId, toCurrentProfileId],
  },
};
