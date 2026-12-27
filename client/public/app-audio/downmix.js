// Amphitheater app-audio worklet — channel map.
//
// Input channel count → one [left, right] gain row per input channel.
// This is the only place the map lives. Ours (AW2), MIT like the rest of
// the repo; the surround rows are AW3 (AW-D1).

// −3 dB: the center and the surrounds come in at this gain, each into
// BOTH buses (ITU-R BS.775).
const H = Math.SQRT1_2;

const FL = [1, 0];
const FR = [0, 1];
const CENTER = [H, H];
const LFE = [0, 0]; // the sub-woofer channel: dropped, by the standard
const BACK_LEFT = [H, 0];
const BACK_RIGHT = [0, H];

// The wire carries only a channel count, so layouts are assumed by count
// the way WASAPI and PipeWire order them.
const LAYOUTS = {
  1: [[1, 1]], // mono: both buses at unity
  2: [FL, FR],
  3: [FL, FR, CENTER], // FL FR FC
  4: [FL, FR, BACK_LEFT, BACK_RIGHT], // quad: FL FR BL BR
  6: [FL, FR, CENTER, LFE, BACK_LEFT, BACK_RIGHT], // 5.1
  8: [FL, FR, CENTER, LFE, BACK_LEFT, BACK_RIGHT, BACK_LEFT, BACK_RIGHT], // 7.1: + SL SR
};

/**
 * ITU-R BS.775 (AW-D1): FL/FR at unity into their own bus; the center and
 * every surround at −3 dB into both; the LFE contributes nothing. An
 * unknown count (5, 7, 12…) plays its first two channels and drops the
 * rest — the best guess without a layout on the wire.
 *
 * @param {number} channels
 * @returns {number[][]} `gains[k]` = [left, right] for input channel k
 */
export function downmixGains(channels) {
  const rows = LAYOUTS[channels];
  if (rows) return rows.map((row) => [row[0], row[1]]); // fresh: a caller cannot corrupt the table

  const gains = [];
  for (let k = 0; k < channels; k++)
    gains.push([k === 0 ? 1 : 0, k === 1 ? 1 : 0]);
  return gains;
}
