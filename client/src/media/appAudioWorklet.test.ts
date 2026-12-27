/**
 * Characterization suite for `client/public/app-audio-worklet.js`, the
 * vendored per-app audio processor (AW1, plan at
 * `.scratch/APP-AUDIO-WORKLET.md`).
 *
 * These tests pin the CURRENT file's observable behavior so that the
 * AW2 rewrite can be proven identical. They must stay green on the
 * byte-identical vendored file: when one fails against it, the test is
 * wrong — or it has found a defect, which is pinned here with a comment
 * and fixed by a later slice, never by editing the file. Tests 9–11 and
 * 34 document limitations that AW3 / AW4 replace.
 *
 * Every test loads a fresh module (fresh globals, clock at 0) through
 * the harness in `testing/audioWorklet.ts`.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  RENDER_QUANTUM,
  concat,
  dB,
  deinterleave,
  frequencyOf,
  goertzel,
  lastNonzeroIndex,
  loadAudioWorklet,
  maxAbsDiff,
  maxStep,
  peak,
  ramp,
  restoreAudioWorkletGlobals,
  rms,
  sine,
  trailingSilence,
} from "../testing/audioWorklet";

afterEach(() => {
  restoreAudioWorkletGlobals();
});

/** The node options the real feeder passes (appAudio.ts). */
const NODE_OPTIONS = { processorOptions: { channels: 2 } };

/** A frame as appAudio.ts posts it. */
function pcm(
  sourceId: string,
  samples: Float32Array,
  channels = 1,
  sampleRate = 48_000,
) {
  return { sourceId, samples, channels, sampleRate };
}

/** The even-indexed frames of a mono signal — what exact 2:1 decimation reads. */
function evenFrames(samples: Float32Array): Float32Array {
  const out = new Float32Array(Math.ceil(samples.length / 2));

  for (let i = 0; i < out.length; i++) out[i] = samples[2 * i];

  return out;
}

const isSilent = (block: Float32Array): boolean => block.every((x) => x === 0);

describe("pass-through and buffering", () => {
  it("1. is silent before any message, and process() returns true", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);

    const [l, r] = worklet.render(proc);

    expect(l).toHaveLength(128);
    expect(isSilent(l)).toBe(true);
    expect(isSilent(r)).toBe(true);
    expect(worklet.lastReturn).toBe(true);
  });

  it("2. passes 48 kHz stereo through sample-exact", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, 440, 0.1, 2); // 4800 frames

    worklet.post(proc, pcm("7", samples, 2));

    const [l, r] = worklet.renderBurst(proc, 38); // 4864 frames
    const [left, right] = deinterleave(samples, 2);

    expect(maxAbsDiff(l.subarray(0, 4800), left)).toBeLessThan(1e-7);
    expect(maxAbsDiff(r.subarray(0, 4800), right)).toBeLessThan(1e-7);

    // Past the data: silence, not a held sample.
    expect(isSilent(l.subarray(4800))).toBe(true);
  });

  it("3. renders the first 128 frames in the first quantum — no startup latency", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, 440, 0.1, 2);

    worklet.post(proc, pcm("7", samples, 2));

    const [l] = worklet.render(proc);

    expect(
      maxAbsDiff(l, deinterleave(samples, 2)[0].subarray(0, 128)),
    ).toBeLessThan(1e-7);
  });

  it("4. one 1024-frame message ≡ eight 128-frame messages delivered just in time", async () => {
    const worklet = await loadAudioWorklet();
    const samples = sine(48_000, 440, 1024 / 48_000, 1); // 1024 frames
    const whole = new worklet.Processor(NODE_OPTIONS);
    const piecemeal = new worklet.Processor(NODE_OPTIONS);

    worklet.post(whole, pcm("a", samples));
    const [fromWhole] = worklet.renderBurst(whole, 8);

    const fromPieces: Float32Array[] = [];

    for (let i = 0; i < 8; i++) {
      worklet.post(
        piecemeal,
        pcm("b", samples.subarray(i * 128, (i + 1) * 128)),
      );
      fromPieces.push(worklet.render(piecemeal)[0]);
    }

    expect(maxAbsDiff(concat(fromPieces), fromWhole)).toBeLessThan(1e-7);
  });

  it("5. lands distinct L/R content on the right buses (no swap)", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, [440, 880], 0.1, 2);

    worklet.post(proc, pcm("7", samples, 2));

    const [l, r] = worklet.renderBurst(proc, 37); // 4736 frames
    const [left, right] = deinterleave(samples, 2);

    expect(maxAbsDiff(l, left.subarray(0, 4736))).toBeLessThan(1e-7);
    expect(maxAbsDiff(r, right.subarray(0, 4736))).toBeLessThan(1e-7);

    // …and the two really are different signals.
    expect(maxAbsDiff(l, r)).toBeGreaterThan(0.1);
  });

  it("6. renders 256-frame quanta and a mono output bus", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, [440, 880], 0.1, 2);
    const [left] = deinterleave(samples, 2);

    worklet.post(proc, pcm("7", samples, 2));

    const [wide] = worklet.render(proc, 256);

    expect(wide).toHaveLength(256);
    expect(maxAbsDiff(wide, left.subarray(0, 256))).toBeLessThan(1e-7);

    const [mono] = worklet.render(proc, 128, 1);

    expect(mono).toHaveLength(128);
    expect(maxAbsDiff(mono, left.subarray(256, 384))).toBeLessThan(1e-7);
  });

  it("7. holds 60 s at the Linux cadence: 1024-frame packets, 8-quantum bursts", async () => {
    const SECONDS = 60;
    const PACKET_FRAMES = 1024; // one PipeWire quantum = 21.33 ms at 48 kHz
    const PACKET_MS = (PACKET_FRAMES / 48_000) * 1000;
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, 1000, SECONDS, 2);
    const [left] = deinterleave(samples, 2);
    const packets = Math.floor(left.length / PACKET_FRAMES); // 2812

    for (let k = 0; k < packets; k++) {
      const piece = samples.subarray(
        k * PACKET_FRAMES * 2,
        (k + 1) * PACKET_FRAMES * 2,
      );

      worklet.schedule(pcm("app", piece, 2), k * PACKET_MS);
    }

    const bursts: Float32Array[][] = [];

    for (let k = 0; k < packets; k++) bursts.push(worklet.renderBurst(proc, 8));

    const l = concat(bursts.map((b) => b[0]));
    const afterFirst = l.subarray(1024); // the first burst is the startup

    expect(l.every(Number.isFinite)).toBe(true);
    expect(
      Math.abs(rms(afterFirst) / rms(left.subarray(1024)) - 1),
    ).toBeLessThan(0.001);

    // A dropout or a skip would step by up to the amplitude; the sine's
    // own largest step is a small fraction of that.
    expect(maxStep(afterFirst)).toBeLessThanOrEqual(maxStep(left) + 1e-9);

    // Directly: not one burst ends in silence.
    expect(bursts.filter((b) => trailingSilence(b) > 0)).toHaveLength(0);
  });
});

describe("channels", () => {
  it("8. mono plays on both buses, equal", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, 440, 0.1, 1);

    worklet.post(proc, pcm("m", samples, 1));

    const [l, r] = worklet.renderBurst(proc, 38);

    expect(maxAbsDiff(l.subarray(0, 4800), samples)).toBeLessThan(1e-7);
    expect(maxAbsDiff(r.subarray(0, 4800), samples)).toBeLessThan(1e-7);
  });

  // AW3 (AW-D1, ruled 2026-12-27): ITU-R BS.775 — FL/FR at unity, the
  // center and the surrounds at −3 dB (×1/√2) into BOTH buses, the LFE
  // dropped. The wire carries only a channel count, so layouts are
  // assumed by count: 3 = FL FR FC; 4 = quad; 6 = 5.1 (FL FR FC LFE
  // BL BR); 8 = 7.1 (+ SL SR). These four replace AW1's tests 9–11,
  // which pinned the center-drop.

  /** One tone per channel: even frequencies, each a whole number of
   *  cycles in the half second measured, so no tone leaks into
   *  another's Goertzel bin. */
  const TONES = [440, 880, 2000, 3000, 4000, 5000, 6000, 7000];
  const H = Math.SQRT1_2; // −3 dB
  const FL: [number, number] = [1, 0];
  const FR: [number, number] = [0, 1];
  const BOTH: [number, number] = [H, H];
  const LEFT: [number, number] = [H, 0];
  const RIGHT: [number, number] = [0, H];
  const SILENT: [number, number] = [0, 0];

  /** Posts one tone per input channel at 0.2 — five of them summed with
   *  their gains stay under the clamp — and measures every channel's gain
   *  into each bus: its tone's Goertzel magnitude in the bus over the
   *  channel's own. */
  async function expectGains(
    layout: string,
    expected: readonly (readonly [string, readonly [number, number]])[],
  ) {
    const channels = expected.length;
    const freqs = TONES.slice(0, channels);
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, freqs, 1, channels, 0.2);
    const split = deinterleave(samples, channels);

    worklet.post(proc, pcm(layout, samples, channels));

    const [l, r] = worklet.renderBurst(proc, 188); // 24064 frames

    for (let k = 0; k < channels; k++) {
      const [name, gains] = expected[k];
      const own = goertzel(split[k].subarray(0, 24_000), 48_000, freqs[k]);
      const intoLeft = goertzel(l.subarray(0, 24_000), 48_000, freqs[k]) / own;
      const intoRight = goertzel(r.subarray(0, 24_000), 48_000, freqs[k]) / own;
      expect(intoLeft, `${layout}: ${name} into L`).toBeCloseTo(gains[0], 5);
      expect(intoRight, `${layout}: ${name} into R`).toBeCloseTo(gains[1], 5);
    }
  }

  it("35. 5.1 (FL FR FC LFE BL BR): center and surrounds at −3 dB into both buses, FL/FR at unity, the LFE silent", async () => {
    await expectGains("5.1", [
      ["FL", FL],
      ["FR", FR],
      ["FC", BOTH],
      ["LFE", SILENT],
      ["BL", LEFT],
      ["BR", RIGHT],
    ]);
  });

  it("36. 7.1: the same, and SL/SR at −3 dB on their own side", async () => {
    await expectGains("7.1", [
      ["FL", FL],
      ["FR", FR],
      ["FC", BOTH],
      ["LFE", SILENT],
      ["BL", LEFT],
      ["BR", RIGHT],
      ["SL", LEFT],
      ["SR", RIGHT],
    ]);
  });

  it("37. quad (FL FR BL BR): the backs at −3 dB on their own side", async () => {
    await expectGains("quad", [
      ["FL", FL],
      ["FR", FR],
      ["BL", LEFT],
      ["BR", RIGHT],
    ]);
  });

  it("38. 3-channel (FL FR FC): the center at −3 dB into both", async () => {
    await expectGains("3ch", [
      ["FL", FL],
      ["FR", FR],
      ["FC", BOTH],
    ]);
  });

  it("39. a 5.1 source with every channel at full scale: clamped to ±1, never NaN", async () => {
    // In phase is the worst case — the gains sum to 2.41 at the peak —
    // and a tone per channel the realistic one; at 48 kHz (step 1) and
    // 44.1 kHz (interpolated).
    const inPhase = (rate: number): Float32Array => {
      const one = sine(rate, 440, 1, 1, 1);
      const s = new Float32Array(one.length * 6);
      for (let n = 0; n < one.length; n++)
        for (let c = 0; c < 6; c++) s[n * 6 + c] = one[n];
      return s;
    };
    const cases: readonly [number, Float32Array][] = [
      [48_000, inPhase(48_000)],
      [44_100, inPhase(44_100)],
      [48_000, sine(48_000, TONES.slice(0, 6), 1, 6, 1)],
      [44_100, sine(44_100, TONES.slice(0, 6), 1, 6, 1)],
    ];

    for (const [rate, samples] of cases) {
      const worklet = await loadAudioWorklet();
      const proc = new worklet.Processor(NODE_OPTIONS);
      worklet.post(proc, pcm("loud", samples, 6, rate));

      const [l, r] = worklet.renderBurst(proc, 188);

      for (const bus of [l, r]) {
        expect(Array.from(bus.subarray(0, 20_000)).every(Number.isFinite)).toBe(
          true,
        );
        expect(peak(bus)).toBeLessThanOrEqual(1);
        expect(rms(bus.subarray(0, 20_000))).toBeGreaterThan(0.5); // audible, not eaten
      }
    }
  });

  /** A 32-bit FNV-1a over the raw float bits of both buses. */
  function fingerprint(u32: Uint32Array): string {
    let h = 0x811c9dc5;
    for (const word of u32) {
      h ^= word;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  }

  /** The two common cases, end to end: one second of audio, then two
   *  bursts past the drain so the hold and the re-anchor are in the hash
   *  too. */
  async function renderHash(channels: 1 | 2): Promise<string> {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = new Float32Array(48_000 * channels);
    const l = sine(48_000, 440, 1, 1, 0.5);
    const r = sine(48_000, 880, 1, 1, 0.3);
    for (let n = 0; n < 48_000; n++)
      for (let c = 0; c < channels; c++)
        samples[n * channels + c] = c === 0 ? l[n] : r[n];

    worklet.post(proc, pcm(`hash${channels}`, samples, channels));

    const [left, right] = worklet.renderBurst(proc, 375 + 16); // 1 s, then 2 bursts

    return fingerprint(new Uint32Array(concat([left, right]).buffer));
  }

  it("40. stereo and mono are bit-identical to before AW3 — the two common cases must not move", async () => {
    // Recorded on the AW2 tree (9144785), before the surround table
    // landed, by this very code.
    expect(await renderHash(2)).toBe("32df266a");
    expect(await renderHash(1)).toBe("7d3e89c5");
  });
});

describe("resampling", () => {
  /** Goertzel magnitude of a native tone of the same amplitude and window — the 0 dB reference. */
  const nativeLevel = (rate: number, freq: number, seconds = 1): number =>
    goertzel(sine(rate, freq, seconds, 1), rate, freq);

  it("12. 44.1 → 48 kHz: output length ratio within 0.5 % of 48/44.1", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = ramp(44_100, 1, 1); // 44100 frames

    worklet.post(proc, pcm("r", samples, 1, 44_100));

    const [l] = worklet.renderBurst(proc, 377); // 48256 frames
    const rendered = lastNonzeroIndex(l) + 1;

    expect(
      Math.abs(rendered / 44_100 - 48_000 / 44_100) / (48_000 / 44_100),
    ).toBeLessThan(0.005);
  });

  it("13. 44.1 → 48 kHz: 440 Hz preserved (±1 %), level within 0.5 dB", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(44_100, 440, 1.5, 1);

    worklet.post(proc, pcm("t", samples, 1, 44_100));

    const [l] = worklet.renderBurst(proc, 563); // 72064 frames
    const window = l.subarray(4800, 52_800); // 1 s from 0.1 s

    expect(Math.abs(frequencyOf(window, 48_000) - 440) / 440).toBeLessThan(
      0.01,
    );
    expect(
      Math.abs(dB(goertzel(window, 48_000, 440) / nativeLevel(48_000, 440))),
    ).toBeLessThan(0.5);
  });

  it("14. 96 → 48 kHz: a 1 kHz tone survives decimation — exactly every other sample", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(96_000, 1000, 1, 1); // 96000 frames

    worklet.post(proc, pcm("d", samples, 1, 96_000));

    const [l] = worklet.renderBurst(proc, 377);

    // The step is exactly 2, so the fractional phase is always 0 and
    // nothing is interpolated: output frame m is input frame 2m.
    expect(maxAbsDiff(l.subarray(0, 48_000), evenFrames(samples))).toBeLessThan(
      1e-7,
    );
    expect(isSilent(l.subarray(48_000))).toBe(true);

    const window = l.subarray(0, 48_000);

    expect(Math.abs(frequencyOf(window, 48_000) - 1000) / 1000).toBeLessThan(
      0.01,
    );
    expect(
      Math.abs(dB(goertzel(window, 48_000, 1000) / nativeLevel(48_000, 1000))),
    ).toBeLessThan(0.5);
  });

  it("15. a 48 kHz source in a 44.1 kHz context keeps 440 Hz", async () => {
    const worklet = await loadAudioWorklet(44_100);
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, 440, 1.5, 1);

    worklet.post(proc, pcm("x", samples, 1, 48_000));

    const [l] = worklet.renderBurst(proc, 520); // 66560 frames at 44.1 kHz
    const window = l.subarray(4410, 48_510); // 1 s from 0.1 s

    expect(Math.abs(frequencyOf(window, 44_100) - 440) / 440).toBeLessThan(
      0.01,
    );
    expect(
      Math.abs(dB(goertzel(window, 44_100, 440) / nativeLevel(44_100, 440))),
    ).toBeLessThan(0.5);
  });

  it("16. pins linear interpolation's roll-off: 10 kHz from 44.1 kHz sits at −1.49 dB ± 0.1 dB", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(44_100, 10_000, 1.5, 1);

    worklet.post(proc, pcm("hi", samples, 1, 44_100));

    const [l] = worklet.renderBurst(proc, 563);
    const window = l.subarray(4800, 52_800); // 1 s
    const gain = dB(
      goertzel(window, 48_000, 10_000) / nativeLevel(48_000, 10_000),
    );

    // The fundamental's coherent gain through linear interpolation is
    // sinc²(π f / fs) = (sin(x) / x)² at x = π · 10 kHz / 44.1 kHz =
    // 0.843 → −1.49 dB (measured −1.495). The plan's |cos(π f / fs)|
    // (−2.42 dB) is a two-tap average's response, not interpolation's —
    // the test was corrected to the file, not the file to the plan.
    expect(gain).toBeGreaterThan(-1.6);
    expect(gain).toBeLessThan(-1.4);
  });

  it("17. a 44.1 kHz and a 48 kHz source on their own just-in-time cadences, 10 s: neither starves", async () => {
    const SECONDS = 10;
    const BURSTS = 938; // 4 quanta each → 480256 frames ≥ 10 s
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const linux = sine(48_000, 440, SECONDS, 1); // 1024-frame packets every 21.33 ms
    const windows = sine(44_100, 1000, SECONDS, 1); // 441-frame packets every 10 ms

    for (let k = 0; k * 1024 < linux.length; k++) {
      worklet.schedule(
        pcm("linux", linux.subarray(k * 1024, (k + 1) * 1024)),
        1 + k * (1024 / 48),
      );
    }

    for (let k = 0; k * 441 < windows.length; k++) {
      worklet.schedule(
        pcm("win", windows.subarray(k * 441, (k + 1) * 441), 1, 44_100),
        0.5 + k * 10,
      );
    }

    const bursts: Float32Array[][] = [];

    for (let j = 0; j < BURSTS; j++) bursts.push(worklet.renderBurst(proc, 4));

    const window = concat(bursts.map((b) => b[0])).subarray(48_000, 480_000); // 9 s from 1 s

    /** The same signal rendered alone in instant mode, a second at a
     *  time so the 1.5 s backpressure cap never trips — its ideal level. */
    const alone = (samples: Float32Array, rate: number): Float32Array => {
      const solo = new worklet.Processor(NODE_OPTIONS);
      const blocks: Float32Array[] = [];

      for (let start = 0; start < samples.length; start += rate) {
        worklet.post(
          solo,
          pcm("ref", samples.subarray(start, start + rate), 1, rate),
        );
        blocks.push(worklet.renderBurst(solo, 375)[0]);
      }

      return concat(blocks).subarray(48_000, 480_000);
    };

    // The author's original bug (one shared FIFO) starved these 9 % and
    // 54 %; per-source buffers leave each tone's level whole.
    for (const [samples, rate, freq] of [
      [linux, 48_000, 440],
      [windows, 44_100, 1000],
    ] as const) {
      const mixed = goertzel(window, 48_000, freq);
      const ideal = goertzel(alone(samples, rate), 48_000, freq);

      expect(mixed / ideal).toBeGreaterThan(0.995);
    }
  });
});

describe("mixing", () => {
  it("18. two sources sum", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const a = sine(48_000, 440, 0.1, 2, 0.25);
    const b = sine(48_000, 880, 0.1, 2, 0.25);

    worklet.post(proc, pcm("a", a, 2));
    worklet.post(proc, pcm("b", b, 2));

    const [l] = worklet.renderBurst(proc, 38);
    const [aL] = deinterleave(a, 2);
    const [bL] = deinterleave(b, 2);
    const expected = aL.map((x, i) => x + bL[i]);

    expect(maxAbsDiff(l.subarray(0, 4800), expected)).toBeLessThan(1e-7);
  });

  it("19. two full-scale sources clamp to ±1 — no NaN, no Inf", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, 440, 0.1, 2, 1);

    worklet.post(proc, pcm("a", samples, 2));
    worklet.post(proc, pcm("b", samples, 2));

    const [l] = worklet.renderBurst(proc, 38);
    const [left] = deinterleave(samples, 2);

    expect(
      maxAbsDiff(
        l.subarray(0, 4800),
        left.map((x) => Math.max(-1, Math.min(1, 2 * x))),
      ),
    ).toBeLessThan(1e-7);

    // The clamp really engaged: the raw sum peaks at 2.
    expect(peak(left.map((x) => 2 * x))).toBeGreaterThan(1.9);
    expect(peak(l)).toBe(1);
    expect(l.every(Number.isFinite)).toBe(true);
  });

  it("20. one source ending leaves the other untouched", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const a = sine(48_000, 440, 0.1, 2, 0.25); // 4800 frames
    const b = sine(48_000, 880, 0.2, 2, 0.25); // 9600 frames

    worklet.post(proc, pcm("a", a, 2));
    worklet.post(proc, pcm("b", b, 2));

    const [l] = worklet.renderBurst(proc, 77); // 9856 frames
    const [aL] = deinterleave(a, 2);
    const [bL] = deinterleave(b, 2);
    const expected = new Float32Array(9856);

    for (let i = 0; i < 4800; i++) expected[i] = aL[i] + bL[i];
    for (let i = 4800; i < 9600; i++) expected[i] = bL[i];

    expect(maxAbsDiff(l, expected)).toBeLessThan(1e-7);

    // Nothing of A replays after its end.
    expect(isSilent(l.subarray(9600))).toBe(true);
  });
});

describe("backpressure and underrun", () => {
  it("21. one 2 s message at once: playback starts at 1.75 s", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = ramp(48_000, 2, 1); // each sample is its own position: frame / 95999

    worklet.post(proc, pcm("r", samples));

    const [l] = worklet.render(proc);

    // Backlog 2 s > cap 1.5 s → readPos = write − 0.25 s = frame 84000.
    expect(l[0]).toBe(samples[84_000]);
    expect(maxAbsDiff(l, samples.subarray(84_000, 84_128))).toBeLessThan(1e-7);
  });

  it("22. the cap is strictly greater than 1.5 s: three 0.5 s messages don't skip, four do", async () => {
    const worklet = await loadAudioWorklet();
    const half = ramp(48_000, 0.5, 1); // 24000 frames

    const three = new worklet.Processor(NODE_OPTIONS);

    for (let i = 0; i < 3; i++) worklet.post(three, pcm("a", half));

    const [l3] = worklet.render(three);

    // Backlog exactly 1.5 s is not greater than the cap: playback starts at the ramp's 0.
    expect(l3[0]).toBe(0);
    expect(l3[1]).toBe(half[1]);

    const four = new worklet.Processor(NODE_OPTIONS);

    for (let i = 0; i < 4; i++) worklet.post(four, pcm("b", half));

    const [l4] = worklet.render(four);

    // Backlog 2 s → skip to 0.25 s of backlog: 1.75 s in, which is
    // 12000 frames into the fourth message.
    expect(l4[0]).toBe(half[12_000]);
    expect(l4[0]).toBeGreaterThan(0.49);
  });

  it("23. 0.5 s fed, 1 s rendered: the tail is silent", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = ramp(48_000, 0.5, 1);

    worklet.post(proc, pcm("r", samples));

    const [l] = worklet.renderBurst(proc, 375); // 48000 frames

    expect(maxAbsDiff(l.subarray(0, 24_000), samples)).toBeLessThan(1e-7);
    expect(isSilent(l.subarray(24_000))).toBe(true);
  });

  it("24. after an underrun, new data plays from its own start — the re-anchor", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);

    // A 96 kHz source advances two frames per output; an odd frame
    // count leaves the read position one frame PAST the write head
    // when the buffer drains. The re-anchor pulls it back, so the next
    // message begins at its frame 0 rather than at frame 2.
    const odd = ramp(96_000, 9601 / 96_000, 1); // 9601 frames
    const next = ramp(96_000, 0.1, 1); // 9600 frames

    worklet.post(proc, pcm("a", odd, 1, 96_000));

    const [drained] = worklet.renderBurst(proc, 38); // 4864 frames

    expect(drained[4800]).toBe(odd[9600]); // the last frame, held at the edge
    expect(isSilent(drained.subarray(4801))).toBe(true);

    worklet.post(proc, pcm("a", next, 1, 96_000));

    const [l] = worklet.renderBurst(proc, 38);

    // next[0] is 0 — had the position stayed past the write head, this
    // would read next[2] instead.
    expect(l[0]).toBe(0);
    expect(maxAbsDiff(l.subarray(0, 4800), evenFrames(next))).toBeLessThan(
      1e-7,
    );
    expect(isSilent(l.subarray(4800))).toBe(true);
  });

  /** Posts `old`, renders one quantum of it, then `next` in the new
   *  format; the output must equal what `next` renders on a fresh
   *  processor — none of the old buffer survives. */
  async function expectFormatChangeDropsOldBuffer(
    old: Float32Array,
    next: Float32Array,
    nextChannels: number,
    nextRate: number,
  ) {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);

    worklet.post(proc, pcm("x", old, 2));
    worklet.render(proc);
    worklet.post(proc, pcm("x", next, nextChannels, nextRate));

    const changed = worklet.renderBurst(proc, 38);

    const fresh = new worklet.Processor(NODE_OPTIONS);

    worklet.post(fresh, pcm("x", next, nextChannels, nextRate));

    const reference = worklet.renderBurst(fresh, 38);

    expect(changed.map((bus) => bus.length)).toEqual(
      reference.map((bus) => bus.length),
    );
    changed.forEach((bus, c) =>
      expect(maxAbsDiff(bus, reference[c])).toBeLessThan(1e-7),
    );
  }

  it("25a. a rate change drops the old buffer — the new format plays from its own start", async () => {
    const old = sine(48_000, [440, 880], 0.5, 2);
    const next = sine(44_100, [1000, 2000], 0.1, 2);

    await expectFormatChangeDropsOldBuffer(old, next, 2, 44_100);
  });

  it("25b. a channel-count change drops the old buffer the same way", async () => {
    const old = sine(48_000, [440, 880], 0.5, 2);
    const next = sine(48_000, 1000, 0.1, 1);

    await expectFormatChangeDropsOldBuffer(old, next, 1, 48_000);
  });
});

describe("hygiene", () => {
  it("26. ignores empty and missing samples — nothing thrown, nothing buffered", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const junk = [
      null,
      undefined,
      {},
      { samples: null },
      { samples: new Float32Array(0) },
      {
        sourceId: "e",
        samples: new Float32Array(0),
        channels: 2,
        sampleRate: 48_000,
      },
    ];

    for (const message of junk)
      expect(() => worklet.post(proc, message)).not.toThrow();

    expect(proc.sources.size).toBe(0);

    const [l] = worklet.render(proc);

    expect(isSilent(l)).toBe(true);
  });

  it("27. a sub-frame message renders nothing and throws nothing", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);

    // One sample, two channels: floor(1 / 2) = 0 frames. (It still
    // creates the source and refreshes its staleness clock — an
    // internal quirk, deliberately not pinned.)
    worklet.post(proc, {
      sourceId: "s",
      samples: new Float32Array([0.5]),
      channels: 2,
    });

    const [l] = worklet.render(proc);

    expect(isSilent(l)).toBe(true);

    // …and the source is still usable afterwards.
    const samples = sine(48_000, 440, 0.1, 2);

    worklet.post(proc, pcm("s", samples, 2));

    const [l2] = worklet.render(proc);

    expect(
      maxAbsDiff(l2, deinterleave(samples, 2)[0].subarray(0, 128)),
    ).toBeLessThan(1e-7);
  });

  it('28. a missing sourceId lands in the "unknown" bucket — two such messages share one buffer', async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const a = sine(48_000, 440, 0.1, 1);
    const b = sine(48_000, 880, 0.1, 1);

    worklet.post(proc, { samples: a, channels: 1, sampleRate: 48_000 });
    worklet.post(proc, {
      sourceId: null,
      samples: b,
      channels: 1,
      sampleRate: 48_000,
    });

    expect([...proc.sources.keys()]).toEqual(["unknown"]);

    const [l] = worklet.renderBurst(proc, 76); // 9728 frames

    // One source: B follows A rather than summing with it.
    expect(maxAbsDiff(l.subarray(0, 4800), a)).toBeLessThan(1e-7);
    expect(maxAbsDiff(l.subarray(4800, 9600), b)).toBeLessThan(1e-7);
  });

  it("29. missing channels default to 2, missing sampleRate to 48000", async () => {
    const worklet = await loadAudioWorklet();

    // A stereo signal posted without `channels` lands as stereo.
    const stereo = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(48_000, [440, 880], 0.1, 2);

    worklet.post(stereo, { sourceId: "a", samples, sampleRate: 48_000 });

    const [l, r] = worklet.render(stereo);
    const [left, right] = deinterleave(samples, 2);

    expect(maxAbsDiff(l, left.subarray(0, 128))).toBeLessThan(1e-7);
    expect(maxAbsDiff(r, right.subarray(0, 128))).toBeLessThan(1e-7);

    // 441 frames at 44.1 kHz posted without a rate are read as 48 kHz:
    // they render as 441 frames, not 480.
    const unrated = new worklet.Processor(NODE_OPTIONS);

    worklet.post(unrated, {
      sourceId: "b",
      samples: ramp(44_100, 441 / 44_100, 1),
      channels: 1,
    });

    const [u] = worklet.renderBurst(unrated, 4);

    expect(lastNonzeroIndex(u) + 1).toBe(441);
  });

  // DEFECT, pinned as-is: `staleAfterMs = 10_000` is compared against
  // `currentTime − lastMsgAt`, and currentTime is in SECONDS — so the
  // "10 s" stale sweep is really a 10,000-second (2 h 46 m) one. The
  // sweep itself runs every 400 process() calls; it just almost never
  // finds anything to remove, and stale sources keep their buffers for
  // hours. AW2 should fix the unit (one constant) and flip these three
  // tests to 10 s — the maintainer's call (parity vs. fix).

  it("30. a drained source silent for 10.5 s is NOT dropped — the threshold is 10,000 SECONDS; past it, the next sweep drops it", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);

    worklet.post(proc, pcm("a", ramp(48_000, 0.1, 1)));
    worklet.renderBurst(proc, 38); // drained
    worklet.advance(10.5);
    worklet.renderBurst(proc, 400); // a sweep runs here

    expect(proc.sources.size).toBe(1);

    worklet.advance(10_001);

    let quanta = 0;

    while (proc.sources.size > 0 && quanta < 400) {
      worklet.render(proc);
      quanta++;
    }

    expect(proc.sources.size).toBe(0);
  });

  it("31. a source silent past the threshold but still buffered is NOT dropped — until it drains", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);

    // 1.5 s at once: the largest message the 1.5 s backpressure cap lets
    // through unskipped, so the source stays buffered through a sweep.
    worklet.post(proc, pcm("long", ramp(48_000, 1.5, 1)));
    worklet.renderBurst(proc, 38);
    worklet.advance(10_001);
    worklet.renderBurst(proc, 362); // the 400th call: the sweep sees 51200 of 72000 frames consumed

    const long = proc.sources.get("long");

    expect(proc.sources.size).toBe(1);
    expect(long).toBeDefined();
    expect(long!.readPos).toBeLessThan(long!.write);

    // It drains at call 563; the next sweep (call 800) takes it.
    worklet.renderBurst(proc, 438);

    expect(proc.sources.size).toBe(0);
  });

  it("32. the sweep runs on every 400th process() call", async () => {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);

    worklet.post(proc, pcm("a", ramp(48_000, 0.1, 1)));
    worklet.renderBurst(proc, 38); // drained — 38 calls
    worklet.advance(10_001);

    let calls = 38;

    while (proc.sources.size > 0 && calls < 1000) {
      worklet.render(proc);
      calls++;
    }

    expect(calls).toBe(400);
  });

  it("33. registers as amphitheater-app-audio (AW-D4; AW1 pinned relay-app-audio)", async () => {
    const worklet = await loadAudioWorklet();

    expect(worklet.name).toBe("amphitheater-app-audio");
  });
});

describe("the cadence measurement (AW-D2)", () => {
  const PACKET_FRAMES = 441; // one WASAPI packet: 10 ms at 44.1 kHz
  const PACKET_MS = 10;
  const BURST_FRAMES = 4 * RENDER_QUANTUM; // 512 frames = 10.667 ms at 48 kHz
  const SWEEP_SECONDS = 2;
  const WARMUP_MS = 200; // the startup transient is over within 160 ms; count steady state only
  const PHASES_MS = Array.from({ length: 21 }, (_, i) => i / 2); // 0…10 ms in 0.5 ms steps

  /** 441-frame packets every 10 ms at `phaseMs` (plus `jitterMs(k)`, if
   *  any), bursts of 4 quanta for 2 s: how many bursts past the warm-up
   *  end in silence, and how many frames of silence that is. The signal
   *  runs half a second past the window so the stream's end can never
   *  masquerade as an underrun. One load per run — the clock is the load's. */
  async function measure(
    phaseMs: number,
    jitterMs: (k: number) => number = () => 0,
  ) {
    const worklet = await loadAudioWorklet();
    const proc = new worklet.Processor(NODE_OPTIONS);
    const samples = sine(44_100, 1000, SWEEP_SECONDS + 0.5, 1);
    const packets = Math.floor(samples.length / PACKET_FRAMES);

    for (let k = 0; k < packets; k++) {
      const piece = samples.subarray(
        k * PACKET_FRAMES,
        (k + 1) * PACKET_FRAMES,
      );

      worklet.schedule(
        pcm("app", piece, 1, 44_100),
        phaseMs + k * PACKET_MS + jitterMs(k),
      );
    }

    let bursts = 0;
    let underruns = 0;
    let silentFrames = 0;

    for (let j = 0; ; j++) {
      const startMs = ((j * BURST_FRAMES) / 48_000) * 1000;

      if (startMs >= SWEEP_SECONDS * 1000) break;

      const block = worklet.renderBurst(proc, 4);

      if (startMs < WARMUP_MS) continue;

      bursts++;

      const silent = trailingSilence(block);

      if (silent > 0) {
        underruns++;
        silentFrames += silent;
      }
    }

    return { bursts, underruns, silentFrames };
  }

  it("34. the phase sweep, jitter-free: no phase underruns in steady state — on a knife edge", async () => {
    const results = [];

    for (const phase of PHASES_MS)
      results.push({ phase, ...(await measure(phase)) });

    // MEASURED on the vendored file (2026-12-27): 0 of 21 phases underrun
    // in steady state. The backlog self-forms — the first burst that sees
    // two packets (within 160 ms, for every phase) starts a 15-burst cycle:
    // fourteen bursts with one packet each drain it by 32 output frames
    // apiece, the fifteenth sees two again. At the cycle's lowest point
    // EXACTLY the 512 frames the burst consumes are available — zero
    // slack, once every 160 ms, for every phase. Jitter-free input never
    // falls off that edge; jitter does (34b). The plan predicted chronic
    // underruns here and was wrong about the jitter-free case.
    //
    // AW4's playout target keeps this at 0 by design; 34b is the test
    // that flips.
    expect(results.filter((r) => r.underruns > 0)).toHaveLength(0);
    expect(results.every((r) => r.bursts === 169)).toBe(true);
  });

  it("34b. the same sweep with packet jitter: sporadic short dropouts in most phases — AW4 flips every row to 0", async () => {
    // Packet k arrives jitter(k) × amplitude late — a fixed hash in
    // [0, 1): the order of a loopback WebSocket hop plus a main-thread
    // post, scaled per row. The dropouts are short (31–156 frames, 0.65
    // to 3.3 ms) and sporadic (one to four per 1.8 s in an affected
    // phase) — ticks, not the plan's chronic 6 % loss.
    //
    // MEASURED (2026-12-27): phases with ≥ 1 underrun, per amplitude.
    const jitter = (k: number): number => ((k * 7919) % 1000) / 1000;

    for (const [amplitudeMs, underrunPhases] of [
      [0.5, 4],
      [1, 8],
      [2, 14],
      [5, 18],
    ] as const) {
      const results = [];

      for (const phase of PHASES_MS) {
        results.push({
          phase,
          ...(await measure(phase, (k) => jitter(k) * amplitudeMs)),
        });
      }

      expect(
        results.filter((r) => r.underruns > 0),
        `${amplitudeMs} ms of jitter`,
      ).toHaveLength(underrunPhases);
    }
  });
});
