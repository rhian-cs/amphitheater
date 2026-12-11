/** Unmute target when the user never moved the slider: full volume. */
export const DEFAULT_TILE_VOLUME = 1;

/** Attenuation at the slider floor, in dB (position 0). −60 dB ≈ silence for screen audio. */
const MAX_ATTENUATION_DB = 60;

/**
 * Per-stream viewer preferences (in memory, keyed by shareId).
 *
 * `volume` is always the audible slider position in (0, 1]; `isMuted`
 * tracks mute separately so unmuting always restores the last audible
 * level — even after a tile remounts between the stage grid and the
 * compact strip, or survives a server restart under the same shareId.
 * `isStatsOpen` rides the same record so the stats overlay stays open
 * across pin/unpin too (suppressed while minimized to the strip).
 */
export type TilePrefs = {
  isMuted: boolean;
  volume: number;
  isStatsOpen: boolean;
};

export const DEFAULT_TILE_PREFS: TilePrefs = {
  isMuted: false,
  volume: DEFAULT_TILE_VOLUME,
  isStatsOpen: false,
};

/**
 * Slider position (0–1) → element gain (0–1). Ears hear loudness in
 * dB, so mapping position straight to amplitude spends the slider's
 * top half on ~6 dB of perceptible change and crams the rest into
 * the last few pixels — a loud stream had one knob-notch between
 * "still too loud" and mute. Spreading attenuation evenly in dB
 * (every 10 % of travel = 6 dB) gives the whole track the same
 * perceptual precision. Position 0 is exact silence (mute), not the
 * floor's 0.001; position 1 is exact unity.
 */
export function gainFromVolume(position: number): number {
  if (position <= 0) return 0;
  if (position >= 1) return 1;

  return 10 ** ((-MAX_ATTENUATION_DB * (1 - position)) / 20);
}

/** The slider position / gain input a tile presents: 0 while muted. */
export function effectiveTileVolume(
  prefs: Pick<TilePrefs, "isMuted" | "volume">,
): number {
  return prefs.isMuted ? 0 : prefs.volume;
}

export function toggleTileMuted(prefs: TilePrefs): TilePrefs {
  return { ...prefs, isMuted: !prefs.isMuted };
}

/**
 * Updates volume from the slider. Dragging to 0 mutes without
 * forgetting the last audible position, so a later Unmute click still
 * restores it; dragging above 0 unmutes at the new level.
 */
export function setTileVolume(prefs: TilePrefs, next: number): TilePrefs {
  if (!Number.isFinite(next)) return prefs;
  if (next <= 0) return muteTile(prefs);

  const clamped = Math.min(1, next);

  if (!prefs.isMuted && prefs.volume === clamped) return prefs;

  return { ...prefs, isMuted: false, volume: clamped };
}

/** Autoplay-refusal fallback: marks muted while keeping the audible volume. */
export function muteTile(prefs: TilePrefs): TilePrefs {
  return prefs.isMuted ? prefs : { ...prefs, isMuted: true };
}

export function toggleTileStats(prefs: TilePrefs): TilePrefs {
  return { ...prefs, isStatsOpen: !prefs.isStatsOpen };
}
