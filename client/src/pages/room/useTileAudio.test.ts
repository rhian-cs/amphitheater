import { describe, expect, it } from "vitest";
import { gainFromVolume } from "./useTileAudio";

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
