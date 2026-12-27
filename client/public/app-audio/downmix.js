// Amphitheater app-audio worklet — channel map.
//
// Input channel count → one [left, right] gain row per input channel.
// This is the only place the map lives, so AW3's surround downmix
// (AW-D1: ITU-R BS.775) is a table change and nothing else. Ours (AW2),
// MIT like the rest of the repo.

/**
 * AW2 — the vendored map, pinned by AW1's tests 8–11: a mono source feeds
 * both buses at unity; anything with two or more channels plays FL/FR
 * only, so a 5.1/7.1 source's center, LFE and surrounds are dropped on
 * the floor (the defect AW3 fixes).
 *
 * @param {number} channels
 * @returns {number[][]} `gains[k]` = [left, right] for input channel k
 */
export function downmixGains(channels) {
  if (channels === 1) return [[1, 1]];
  const gains = [];
  for (let k = 0; k < channels; k++)
    gains.push([k === 0 ? 1 : 0, k === 1 ? 1 : 0]);
  return gains;
}
