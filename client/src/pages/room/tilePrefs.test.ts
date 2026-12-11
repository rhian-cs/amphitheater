import { describe, expect, it } from "vitest";
import {
  DEFAULT_TILE_PREFS,
  effectiveTileVolume,
  gainFromVolume,
  muteTile,
  setTileVolume,
  toggleTileMuted,
  toggleTileStats,
} from "./tilePrefs";

describe("gainFromVolume", () => {
  it("maps the endpoints exactly — position 0 is mute, 1 is unity", () => {
    expect(gainFromVolume(0)).toBe(0);
    expect(gainFromVolume(1)).toBe(1);
  });

  it("places the slider midpoint at half the attenuation range (−30 dB)", () => {
    expect(gainFromVolume(0.5)).toBeCloseTo(10 ** -1.5); // ≈ 0.0316
  });

  it("spreads attenuation evenly in dB — equal slider steps, equal level change", () => {
    // dB between two positions: 20·log10(gain ratio). Every 0.1 of
    // travel must cost the same 6 dB, wherever on the track it sits.
    const dbPerStep = (from: number, to: number) =>
      20 * Math.log10(gainFromVolume(from) / gainFromVolume(to));

    expect(dbPerStep(1, 0.9)).toBeCloseTo(6);
    expect(dbPerStep(0.6, 0.5)).toBeCloseTo(6);
    expect(dbPerStep(0.2, 0.1)).toBeCloseTo(6);
  });
});

describe("tilePrefs transitions", () => {
  it("reports 0 effective volume while muted and the audible volume otherwise", () => {
    expect(effectiveTileVolume({ isMuted: false, volume: 0.4 })).toBe(0.4);
    expect(effectiveTileVolume({ isMuted: true, volume: 0.4 })).toBe(0);
  });

  it("toggles mute without losing the remembered audible volume or stats state", () => {
    const quiet = { isMuted: false, volume: 0.35, isStatsOpen: true };
    const muted = toggleTileMuted(quiet);

    expect(muted).toEqual({ isMuted: true, volume: 0.35, isStatsOpen: true });
    expect(toggleTileMuted(muted)).toEqual(quiet);
  });

  it("sets volume above zero (unmuting) and clamps to 1", () => {
    const muted = { ...DEFAULT_TILE_PREFS, isMuted: true, volume: 0.2 };

    expect(setTileVolume(muted, 0.6)).toEqual({
      isMuted: false,
      volume: 0.6,
      isStatsOpen: false,
    });
    expect(setTileVolume(muted, 1.5)).toEqual({
      isMuted: false,
      volume: 1,
      isStatsOpen: false,
    });
  });

  it("mutes at zero or below while keeping the last audible volume", () => {
    const quiet = { isMuted: false, volume: 0.5, isStatsOpen: false };

    expect(setTileVolume(quiet, 0)).toEqual({
      isMuted: true,
      volume: 0.5,
      isStatsOpen: false,
    });
    expect(setTileVolume(quiet, -0.2)).toEqual({
      isMuted: true,
      volume: 0.5,
      isStatsOpen: false,
    });
  });

  it("treats non-finite or unchanged volume writes as identity no-ops", () => {
    const quiet = { isMuted: false, volume: 0.5, isStatsOpen: false };

    expect(setTileVolume(quiet, Number.NaN)).toBe(quiet);
    expect(setTileVolume(quiet, Number.POSITIVE_INFINITY)).toBe(quiet);
    expect(setTileVolume(quiet, 0.5)).toBe(quiet);
  });

  it("muteTile preserves volume and is an identity no-op when already muted", () => {
    const quiet = { isMuted: false, volume: 0.4, isStatsOpen: false };
    const muted = muteTile(quiet);

    expect(muted).toEqual({ isMuted: true, volume: 0.4, isStatsOpen: false });
    expect(muteTile(muted)).toBe(muted);
  });

  it("toggles stats open without touching audio state", () => {
    const quietMuted = { isMuted: true, volume: 0.4, isStatsOpen: false };
    const opened = toggleTileStats(quietMuted);

    expect(opened).toEqual({ isMuted: true, volume: 0.4, isStatsOpen: true });
    expect(toggleTileStats(opened)).toEqual(quietMuted);
  });
});
