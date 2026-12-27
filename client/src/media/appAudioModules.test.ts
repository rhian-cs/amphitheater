/**
 * Unit tests for the app-audio worklet's modules — `client/public/app-audio/`.
 *
 * AW1's characterization suite (`appAudioWorklet.test.ts`) pins the
 * processor through its public interface; these reach into the pieces
 * directly. The modules are pure (no worklet globals): the context rate
 * and the clock are parameters, so vitest imports them as they are.
 *
 * Two rows here are deliberately the AW2 state of things AW3 changes:
 * the channel map, the stale sweep's unit (fixed in AW4: 10 s), and
 * AW4's playout target (the gate) and drift controller. The ring, step,
 * clamp and sweep tests run with the target off (`targetMs: 0`) — the
 * AW2/AW3 behavior — so they pin one thing each; the gate and the
 * controller have their own tests with the default. (The channel map
 * was FL/FR only in AW2;
 * 10,000 of them). Each names the slice that flips it.
 */

import { describe, expect, it } from "vitest";
import { deinterleave, maxAbsDiff, ramp } from "../testing/audioWorklet";

// A template-string specifier keeps TypeScript from resolving `public/`
// (the client tsconfig has no allowJs); the shapes below are the contract.
const MODULES = "../../public/app-audio";
const load = async (name: string): Promise<unknown> =>
  import(`${MODULES}/${name}.js`);

interface Ring {
  channels: number;
  capacity: number;
  data: Float32Array;
  write: number;
  readPos: number;
  origin: number;
  backlog: number;
  append(samples: Float32Array, frames: number): void;
  skipTo(backlog: number): void;
  fill(
    buses: Float32Array[],
    gains: number[][],
    outCh: number,
    frames: number,
    step: number,
  ): void;
}
interface RingModule {
  Ring: new (channels: number, capacity: number) => Ring;
  ringCapacity: (rate: number, seconds: number) => number;
}
interface Source {
  channels: number;
  rate: number;
  targetMs: number;
  targetFrames: number;
  ring: Ring;
  lastMsgAt: number;
  readPos: number;
  write: number;
  backlog: number;
  drained: boolean;
  started: boolean;
  gateAt: number | null;
  correction: number;
  fill: number;
  append(samples: Float32Array, frames: number, now: number): void;
  render(
    buses: Float32Array[],
    outCh: number,
    frames: number,
    ctxRate: number,
    now: number,
  ): void;
  stepFor(ctxRate: number): number;
}
interface SourceModule {
  Source: new (channels: number, rate: number, targetMs?: number) => Source;
  BACKLOG_CAP_S: number;
  SKIP_TO_S: number;
  RING_SECONDS: number;
  TARGET_MS: number;
  CONTROLLER_GAIN: number;
  MAX_CORRECTION: number;
  FILL_SMOOTHING: number;
}
interface Processor {
  ctxRate: number;
  outChannels: number;
  staleAfter: number;
  targetMs: number;
  sources: Map<string, Source>;
  onMessage(msg: unknown): void;
  append(
    id: string,
    samples: Float32Array,
    channels: number,
    rate: number,
  ): void;
  process(outputs: Float32Array[][]): boolean;
}
interface ProcessorModule {
  Processor: new (opts: {
    ctxRate: number;
    outChannels?: number;
    now: () => number;
    staleAfter?: number;
    targetMs?: number;
  }) => Processor;
  SWEEP_EVERY: number;
  STALE_AFTER: number;
}

// Buses start at 0 because fill() ADDS into them — the processor zeroes
// them first, and these tests do the same by hand. A bus that must stay
// untouched is given the sentinel instead: no time code produces it.
const UNTOUCHED = -7;
const buses = (count: number, frames: number): Float32Array[] =>
  Array.from({ length: count }, () => new Float32Array(frames));
const stereo = [
  [1, 0],
  [0, 1],
];

/** An integer time code: frame n holds n on every channel. */
const ints = (frames: number, channels = 1): Float32Array => {
  const samples = new Float32Array(frames * channels);
  for (let n = 0; n < frames; n++) {
    for (let c = 0; c < channels; c++) samples[n * channels + c] = n;
  }
  return samples;
};

const isPow2 = (n: number): boolean => (n & (n - 1)) === 0;

describe("ring.js", () => {
  it("ringCapacity: the power of two at or above the seconds asked, by rate", async () => {
    const { ringCapacity } = (await load("ring")) as RingModule;

    expect(ringCapacity(48_000, 2)).toBe(131_072); // 96 000 → 2^17
    expect(ringCapacity(44_100, 2)).toBe(131_072); // 88 200 → 2^17
    expect(ringCapacity(96_000, 2)).toBe(262_144); // 192 000 → 2^18
    expect(ringCapacity(192_000, 2)).toBe(524_288); // 384 000 → 2^19
    expect(ringCapacity(8_000, 2)).toBe(16_384); // 16 000 → 2^14
    expect(ringCapacity(1, 2)).toBe(2);
    for (const rate of [1, 8_000, 44_100, 48_000, 96_000, 192_000, 1_000_000]) {
      const capacity = ringCapacity(rate, 2);
      expect(isPow2(capacity)).toBe(true);
      expect(capacity).toBeGreaterThanOrEqual(rate * 2);
      expect(capacity / 2).toBeLessThan(rate * 2);
    }
  });

  it("reads at step 1 sample-exact, stops at the write head, and re-anchors there", async () => {
    const { Ring } = (await load("ring")) as RingModule;
    const ring = new Ring(1, 16);
    const samples = ints(10); // 0, 1, 2, … 9
    ring.append(samples, 10);

    const out = buses(1, 16);
    ring.fill(out, [[1, 1]], 1, 16, 1);

    expect(maxAbsDiff(out[0].subarray(0, 10), samples)).toBeLessThan(1e-7);
    // Ran dry exactly at the write head: the cursor is re-anchored there
    // and, the drain being exact, both cursors go home (a rebase).
    expect(ring.backlog).toBe(0);
    expect(ring.readPos).toBe(ring.write);
    expect(ring.origin).toBe(10);
  });

  it("interpolates linearly at a fractional step and holds the last frame at the edge", async () => {
    const { Ring } = (await load("ring")) as RingModule;
    const ring = new Ring(1, 16);
    ring.append(ints(4), 4); // 0, 1, 2, 3

    // Reading at half-frame steps: 0, 0.5, 1, 1.5, 2, 2.5, then 3 twice —
    // i1 is min(i0 + 1, write − 1), so the last frame is held, never
    // reading past what was written. Eight frames, then drained exactly.
    const out = buses(1, 8);
    ring.fill(out, [[1, 1]], 1, 8, 0.5);

    expect(Array.from(out[0])).toEqual([0, 0.5, 1, 1.5, 2, 2.5, 3, 3]);
    expect(ring.write).toBe(0); // rebased: the drain was exact
    expect(ring.readPos).toBe(0);
  });

  it("re-anchors after running dry: the next append plays from its own start", async () => {
    const { Ring } = (await load("ring")) as RingModule;
    const ring = new Ring(1, 16);
    ring.append(ints(3), 3); // 0, 1, 2
    const out = buses(1, 8);
    ring.fill(out, [[1, 1]], 1, 8, 1); // 3 frames, then dry
    expect(Array.from(out[0].subarray(0, 3))).toEqual([0, 1, 2]);
    expect(ring.readPos).toBe(ring.write); // re-anchored at the write head (0: rebased)

    ring.append(new Float32Array([7, 8]), 2); // nothing replayed, nothing skipped
    const again = buses(1, 8);
    ring.fill(again, [[1, 1]], 1, 8, 1);

    expect(Array.from(again[0].subarray(0, 2))).toEqual([7, 8]);
  });

  it("rebases at an exact drain: the logical count goes home, the data stays put", async () => {
    const { Ring } = (await load("ring")) as RingModule;
    const ring = new Ring(1, 16);

    ring.append(ints(5), 5); // slots 0..4
    ring.fill(buses(1, 8), [[1, 1]], 1, 8, 1); // drained exactly
    expect(ring.write).toBe(0);
    expect(ring.readPos).toBe(0);
    expect(ring.origin).toBe(5); // the next append continues at slot 5

    ring.append(new Float32Array([9, 10]), 2); // slots 5, 6
    const out = buses(1, 4);
    ring.fill(out, [[1, 1]], 1, 4, 1);
    expect(Array.from(out[0].subarray(0, 2))).toEqual([9, 10]);
  });

  it("wraps: a message longer than the ring keeps its newest capacity frames", async () => {
    const { Ring } = (await load("ring")) as RingModule;
    const ring = new Ring(1, 8);
    ring.append(ints(20), 20); // 0..19 into 8 slots: 12..19 survive

    ring.skipTo(8);
    const out = buses(1, 8);
    ring.fill(out, [[1, 1]], 1, 8, 1);

    expect(Array.from(out[0])).toEqual([12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it("wraps across appends: a partial read, then more data over the boundary", async () => {
    const { Ring } = (await load("ring")) as RingModule;
    const ring = new Ring(1, 8);
    ring.append(ints(6), 6); // 0..5 at slots 0..5
    ring.fill(buses(1, 4), [[1, 1]], 1, 4, 1); // 4 read: cursor at 4, not drained
    ring.append(
      ints(6).map((v) => v + 6),
      6,
    ); // 6..11 → slots 6, 7, 0, 1, 2, 3

    const out = buses(1, 10);
    ring.fill(out, [[1, 1]], 1, 10, 1); // frames 4..11, then dry

    expect(Array.from(out[0].subarray(0, 8))).toEqual([
      4, 5, 6, 7, 8, 9, 10, 11,
    ]);
  });

  it("skipTo puts the cursor exactly backlog frames behind the write head", async () => {
    const { Ring } = (await load("ring")) as RingModule;
    const ring = new Ring(1, 16);
    ring.append(ints(12), 12);

    ring.skipTo(5);

    expect(ring.readPos).toBe(7);
    expect(ring.backlog).toBe(5);
    const out = buses(1, 6);
    ring.fill(out, [[1, 1]], 1, 6, 1);
    expect(Array.from(out[0].subarray(0, 5))).toEqual([7, 8, 9, 10, 11]);
  });

  it("keeps channels apart and only writes the buses the gains point at", async () => {
    const { Ring } = (await load("ring")) as RingModule;
    const ring = new Ring(2, 16);
    const interleaved = ints(4, 2);
    ring.append(interleaved, 4);

    const both = buses(2, 8);
    ring.fill(both, stereo, 2, 8, 1);
    const [left, right] = deinterleave(interleaved, 2);
    expect(maxAbsDiff(both[0].subarray(0, 4), left)).toBeLessThan(1e-7);
    expect(maxAbsDiff(both[1].subarray(0, 4), right)).toBeLessThan(1e-7);

    // outCh = 1: the right bus is not the ring's business.
    const monoOut = buses(2, 8);
    monoOut[1].fill(UNTOUCHED);
    ring.fill(monoOut, stereo, 1, 8, 1);
    expect(monoOut[0][0]).toBe(0);
    expect(monoOut[1][0] === UNTOUCHED).toBe(true);

    // A channel with no gain row pointing at a live bus costs nothing —
    // and contributes nothing (the 5.1 case, AW2's map).
    const six = new Ring(6, 16);
    const flat = new Float32Array(6 * 3).fill(0.25);
    for (let f = 0; f < 3; f++) flat[f * 6 + 5] = 1; // channel 5 screams
    six.append(flat, 3);
    const out = buses(2, 3);
    six.fill(
      out,
      [
        [1, 0],
        [0, 1],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      2,
      3,
      1,
    );
    expect(Array.from(out[0])).toEqual([0.25, 0.25, 0.25]);
    expect(Array.from(out[1])).toEqual([0.25, 0.25, 0.25]);
  });
});

describe("downmix.js", () => {
  const H = Math.SQRT1_2; // −3 dB
  const load_ = async () =>
    (await load("downmix")) as { downmixGains: (n: number) => number[][] };

  it("AW3's table — ITU-R BS.775 by channel count (AW-D1): FL/FR at unity, the center and the surrounds at −3 dB, the LFE silent", async () => {
    const { downmixGains } = await load_();

    // The two common cases, exactly as AW2 had them (test 40 pins the
    // rendered bytes; this pins the rows).
    expect(downmixGains(1)).toEqual([[1, 1]]);
    expect(downmixGains(2)).toEqual([
      [1, 0],
      [0, 1],
    ]);
    // Layouts are assumed by count — the wire carries nothing else.
    expect(downmixGains(3)).toEqual([
      [1, 0],
      [0, 1],
      [H, H],
    ]); // FL FR FC
    expect(downmixGains(4)).toEqual([
      [1, 0],
      [0, 1],
      [H, 0],
      [0, H],
    ]); // quad
    expect(downmixGains(6)).toEqual([
      [1, 0],
      [0, 1],
      [H, H],
      [0, 0],
      [H, 0],
      [0, H],
    ]); // 5.1: FL FR FC LFE BL BR
    expect(downmixGains(8)).toEqual([
      [1, 0],
      [0, 1],
      [H, H],
      [0, 0],
      [H, 0],
      [0, H],
      [H, 0],
      [0, H],
    ]); // 7.1: + SL SR
  });

  it("an unknown count falls back to the first two channels — the rest is dropped", async () => {
    const { downmixGains } = await load_();

    for (const channels of [5, 7, 12]) {
      const gains = downmixGains(channels);
      expect(gains).toHaveLength(channels);
      expect(gains[0]).toEqual([1, 0]);
      expect(gains[1]).toEqual([0, 1]);
      expect(gains.slice(2).every((g) => g[0] === 0 && g[1] === 0)).toBe(true);
    }
  });

  it("every layout keeps FL and FR in their own bus: the common channels never move", async () => {
    const { downmixGains } = await load_();

    for (const channels of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const gains = downmixGains(channels);
      expect(gains).toHaveLength(channels);
      if (channels === 1) continue; // mono: both buses, by design
      expect(gains[0]).toEqual([1, 0]);
      expect(gains[1]).toEqual([0, 1]);
    }
  });

  it("rows are fresh copies: a caller cannot corrupt the table", async () => {
    const { downmixGains } = await load_();

    downmixGains(6)[2]![0] = 99;
    expect(downmixGains(6)[2]).toEqual([H, H]);
  });

  it("−3 dB is the nominal 20·log10(1/√2)", () => {
    expect(20 * Math.log10(H)).toBeCloseTo(-3.01, 2);
  });
});

describe("source.js", () => {
  it("renders at rate / ctxRate: a 96 kHz source in a 48 kHz context is every other frame", async () => {
    const { Source } = (await load("source")) as SourceModule;
    const source = new Source(2, 96_000, 0); // the target off: the step alone
    const samples = ints(4800, 2);
    source.append(samples, 4800, 0);

    const out = buses(2, 128);
    source.render(out, 2, 128, 48_000, 0);

    const expectedL = new Float32Array(128);
    const expectedR = new Float32Array(128);
    for (let i = 0; i < 128; i++) {
      expectedL[i] = 2 * i;
      expectedR[i] = 2 * i;
    }
    expect(maxAbsDiff(out[0], expectedL)).toBeLessThan(1e-7);
    expect(maxAbsDiff(out[1], expectedR)).toBeLessThan(1e-7);
    expect(source.readPos).toBe(256); // 128 output frames × step 2
  });

  it("the cap is strictly greater than 1.5 s, and a skip leaves exactly 0.25 s", async () => {
    const { Source, BACKLOG_CAP_S, SKIP_TO_S } = (await load(
      "source",
    )) as SourceModule;
    expect(BACKLOG_CAP_S).toBe(1.5);
    expect(SKIP_TO_S).toBe(0.25);

    const exact = new Source(1, 48_000);
    exact.append(ints(72_000), 72_000, 0); // exactly 1.5 s
    expect(exact.readPos).toBe(0); // not strictly greater: no skip

    const over = new Source(1, 48_000);
    over.append(ints(72_001), 72_001, 0);
    expect(over.readPos).toBe(72_001 - 48_000 * 0.25);
    expect(over.backlog).toBe(12_000);
  });

  it("the ring follows the rate; drained flips once everything is read", async () => {
    const { Source, RING_SECONDS } = (await load("source")) as SourceModule;
    expect(RING_SECONDS).toBe(2);

    expect(new Source(2, 96_000).ring.capacity).toBe(262_144);
    expect(new Source(2, 44_100).ring.capacity).toBe(131_072);

    const source = new Source(1, 48_000, 0); // the target off: the cursor alone
    expect(source.drained).toBe(true);
    source.append(ints(300), 300, 0);
    expect(source.drained).toBe(false);
    expect(source.write).toBe(300);
    source.render(buses(1, 128), 1, 128, 48_000, 0);
    source.render(buses(1, 128), 1, 128, 48_000, 0);
    expect(source.drained).toBe(false);
    expect(source.readPos).toBe(256);
    source.render(buses(1, 128), 1, 128, 48_000, 0);
    expect(source.drained).toBe(true);
  });

  it("the gate: a short burst waits for the target's worth, then plays whole; a source already holding the target starts at once", async () => {
    const { Source, TARGET_MS, MAX_CORRECTION } = (await load(
      "source",
    )) as SourceModule;
    expect(TARGET_MS).toBe(40);

    // 20 ms at once: less than the cushion. Held for 40 ms (1920 frames)
    // by the first packet's own clock, then played from its frame 0 — a
    // notification sound is late, not lost.
    const short = new Source(1, 48_000);
    const burst = ramp(1, 960, 1); // 20 ms, normalized: under the clamp
    short.append(burst, 960, 0);

    const out = new Float32Array(1920 + 1024); // the burst, then a quantum of drain
    /** One quantum into a fresh bus (fill() writes at a bus's start),
     *  copied into `out` at its frame. */
    const play = (source: Source, at: number): void => {
      const bus = buses(1, 128);
      source.render(bus, 1, 128, 48_000, at / 48_000);
      out.set(bus[0], at);
    };

    for (let at = 0; at < 1920; at += 128) play(short, at);
    expect(short.started).toBe(false);
    expect(maxAbsDiff(out.subarray(0, 1920), new Float32Array(1920))).toBe(0);

    // The deadline quantum opens it…
    play(short, 1920);
    expect(short.started).toBe(true);

    // …and the burst plays whole (then drains, which re-gates it) —
    // stretched 0.1 %: it opened under the target, and the controller
    // slows it hoping for a cushion that is not coming. 1.7 cents.
    expect(short.correction).toBe(-MAX_CORRECTION);
    for (let at = 2048; at < 1920 + 1024; at += 128) play(short, at);
    expect(maxAbsDiff(out.subarray(1920, 2880), burst)).toBeLessThan(0.002);
    // …then silence (one frame later than the burst's own end), and the
    // drain re-gates it.
    expect(out.subarray(2882).every((v) => v === 0)).toBe(true);
    expect(short.started).toBe(false);
    // 40 ms at once: the gate opens on the spot.
    const full = new Source(1, 48_000);
    full.append(ramp(1, 1920, 1), 1920, 0);
    const now = buses(1, 128);
    full.render(now, 1, 128, 48_000, 0);
    expect(full.started).toBe(true);
    expect(now[0][0]).toBe(0);
  });

  it("the gate closes again after a drain: the next short burst waits again, and the cushion re-forms", async () => {
    const { Source } = (await load("source")) as SourceModule;
    const source = new Source(1, 48_000);

    // A second of audio: opens at once, plays out. (A message of exactly
    // the target would not: as it plays its fill drops under the target
    // and the controller stretches it 0.1 % — two frames short of a drain
    // in fifteen quanta. A real stream's message runs well past that.)
    source.append(ramp(1, 1, 1), 48_000, 0);
    for (let at = 0; at < 48_128; at += 128)
      source.render(buses(1, 128), 1, 128, 48_000, at / 48_000);
    expect(source.drained).toBe(true);
    expect(source.started).toBe(false); // closed by the drain
    expect(source.gateAt).toBeNull();

    // The next 10 ms packet is the first of a new epoch: it waits.
    source.append(ramp(1, 480, 1), 480, 1.1);
    expect(source.gateAt).toBe(1.1);
    const out = buses(1, 128);
    source.render(out, 1, 128, 48_000, 1.1);
    expect(out[0].every((v) => v === 0)).toBe(true);

    // …until four packets (40 ms) are in — a stream re-forms its cushion
    // in three packets' time, well before the 40 ms deadline.
    for (let k = 0; k < 3; k++)
      source.append(ramp(1, 480, 1), 480, 1.1 + k / 100);
    source.render(out, 1, 128, 48_000, 1.14);
    expect(source.started).toBe(true);
  });

  it("the controller: a fill past the target plays faster, one short of it slower — within ±0.1 %, and the error smoothed", async () => {
    const { Source, CONTROLLER_GAIN, MAX_CORRECTION, FILL_SMOOTHING } =
      (await load("source")) as SourceModule;
    expect(CONTROLLER_GAIN).toBe(0.02);
    expect(MAX_CORRECTION).toBe(0.001);
    expect(FILL_SMOOTHING).toBe(8);

    // 100 ms held, 40 asked: the first quantum renders neutral (the
    // correction is computed after it, for the next one), and then the
    // controller asks for 0.02 × 58.7 ms / 40 ms and gets the cap.
    const over = new Source(1, 48_000);
    over.append(ramp(1, 4800, 1), 4800, 0);
    expect(over.correction).toBe(0);
    expect(over.stepFor(48_000)).toBe(1); // the first quantum's step
    over.render(buses(1, 128), 1, 128, 48_000, 0);
    expect(over.correction).toBe(MAX_CORRECTION); // capped, positive: faster
    expect(over.stepFor(48_000)).toBeCloseTo(1.001, 12); // the next quantum's
    // The fill's first sample is the error itself: 4672 − 1920.
    expect(over.fill).toBe(2752);

    // Half the target held (opened by the deadline): 1088 frames under
    // → 0.02 × −1088 / 1920 = −1.1 %, so the cap binds the other way —
    // from the first sample, in the right direction.
    const under = new Source(1, 48_000);
    under.append(ramp(1, 960, 1), 960, 0); // opens on the deadline rule
    under.render(buses(1, 128), 1, 128, 48_000, 0.1);
    under.render(buses(1, 128), 1, 128, 48_000, 0.1 + 128 / 48_000);
    expect(under.correction).toBe(-MAX_CORRECTION);

    // Near the target the loop is linear: 48 frames over (opens at once),
    // one quantum consumed → 80 frames under → −0.02 × 80 / 1920, under
    // the cap — and the fill's first sample is that error itself.
    const near = new Source(1, 48_000);
    near.append(ramp(1, 1968, 1), 1968, 0); // 1920 + 48
    near.render(buses(1, 128), 1, 128, 48_000, 0);
    expect(near.fill).toBe(-80);
    expect(near.correction).toBeCloseTo((0.02 * -80) / 1920, 12);
  });

  it("targetMs 0: no gate, no controller — the AW2/AW3 behavior", async () => {
    const { Source } = (await load("source")) as SourceModule;
    const source = new Source(1, 48_000, 0);
    expect(source.targetFrames).toBe(0);
    source.append(ramp(1, 128, 1), 128, 0);
    const out = buses(1, 128);
    source.render(out, 1, 128, 48_000, 0); // plays at once
    expect(out[0][0]).toBe(0);
    expect(source.drained).toBe(true); // …and a drain re-gates, harmlessly
    expect(source.started).toBe(false);
    expect(source.correction).toBe(0); // and never nudged
  });
});

describe("processor.js", () => {
  // The target off unless a test says otherwise: these pin one policy
  // each. The gate and the controller are tested in source.js above and
  // reach the processor through `targetMs` (threaded, below).
  const makeProcessor = async (
    opts: {
      outChannels?: number;
      staleAfter?: number;
      targetMs?: number;
    } = {},
  ) => {
    const { Processor } = (await load("processor")) as ProcessorModule;
    let now = 0;
    const proc = new Processor({
      ctxRate: 48_000,
      now: () => now,
      targetMs: 0,
      ...opts,
    });
    return { proc, setNow: (t: number) => (now = t) };
  };

  it("targetMs reaches every source: the default is 40, an override is honored", async () => {
    const { proc } = await makeProcessor();
    expect(proc.targetMs).toBe(0); // the factory's
    proc.append("a", ints(4000, 1), 1, 48_000);
    expect(proc.sources.get("a")!.targetMs).toBe(0);

    const { Processor } = (await load("processor")) as ProcessorModule;
    const def = new Processor({ ctxRate: 48_000, now: () => 0 });
    def.append("b", ints(4000, 1), 1, 48_000);
    expect(def.sources.get("b")!.targetMs).toBe(40);

    const custom = await makeProcessor({ targetMs: 25 });
    custom.proc.append("c", ints(4000, 1), 1, 48_000);
    expect(custom.proc.sources.get("c")!.targetMs).toBe(25);
  });

  it("message defaults, the unknown bucket, and the sub-frame message", async () => {
    const { proc, setNow } = await makeProcessor();

    proc.onMessage(null);
    proc.onMessage({ samples: new Float32Array(0) });
    proc.onMessage({ samples: undefined });
    expect(proc.sources.size).toBe(0);

    setNow(5);
    proc.onMessage({ samples: new Float32Array(1) }); // no id, one sample: sub-frame stereo
    expect([...proc.sources.keys()]).toEqual(["unknown"]);
    const unknown = proc.sources.get("unknown")!;
    expect(unknown.channels).toBe(2);
    expect(unknown.rate).toBe(48_000);
    expect(unknown.write).toBe(0); // created, stamped, nothing buffered
    expect(unknown.lastMsgAt).toBe(5);

    proc.onMessage({
      sourceId: 7,
      samples: ints(10, 2),
      channels: 1,
      sampleRate: 44_100,
    });
    expect([...proc.sources.keys()]).toEqual(["unknown", "7"]);
    expect(proc.sources.get("7")!.rate).toBe(44_100);
  });

  it("a format change — rate or channel count — drops the old buffer", async () => {
    const { proc } = await makeProcessor();
    const out = buses(2, 128);

    // A ramp, not a time code: the processor clamps to ±1.
    const first = ramp(1, 256, 2);
    proc.append("app", first, 2, 48_000);
    proc.process([out]); // 128 of 256 frames play
    const [left] = deinterleave(first, 2);
    expect(
      maxAbsDiff(out[0].subarray(0, 128), left.subarray(0, 128)),
    ).toBeLessThan(1e-7);

    proc.append("app", new Float32Array(128).fill(0.5), 2, 44_100); // rate changed
    const fresh = proc.sources.get("app")!;
    expect(fresh.rate).toBe(44_100);
    expect(fresh.write).toBe(64); // only the new message; the old 128 frames are gone

    proc.append("app", new Float32Array(128), 1, 44_100); // channels changed
    expect(proc.sources.get("app")!.channels).toBe(1);
    expect(proc.sources.get("app")!.write).toBe(128);
  });

  it("an empty output returns true and does not advance the sweep counter", async () => {
    const { Processor, SWEEP_EVERY } = (await load(
      "processor",
    )) as ProcessorModule;
    expect(SWEEP_EVERY).toBe(400);
    let now = 0;
    const proc = new Processor({ ctxRate: 48_000, now: () => now });
    proc.append("gone", ints(10), 1, 48_000);
    proc.process([buses(2, 128)]); // drained; its last message was at t = 0
    now = 100_000; // silent (and stale) ever since

    for (let i = 0; i < 1_000; i++) expect(proc.process([])).toBe(true);
    expect(proc.sources.size).toBe(1); // 1 000 empty calls: no sweep

    const out = [buses(2, 128)];
    for (let i = 0; i < SWEEP_EVERY - 2; i++) proc.process(out); // call 399 with outputs
    expect(proc.sources.size).toBe(1);
    proc.process(out); // the 400th
    expect(proc.sources.size).toBe(0);
  });

  it("clamps the summed mix to ±1 and leaves what fits alone", async () => {
    const { proc } = await makeProcessor();
    proc.append("loud", new Float32Array(256).fill(0.75), 2, 48_000);
    proc.append("louder", new Float32Array(256).fill(0.75), 2, 48_000);

    const out = buses(2, 128);
    proc.process([out]);

    expect(Array.from(out[0].subarray(0, 128))).toEqual(
      Array.from({ length: 128 }, () => 1),
    );
    expect(out[1][127]).toBe(1);

    proc.sources.clear();
    proc.append("one", new Float32Array(256).fill(0.5), 2, 48_000);
    const half = buses(2, 128);
    proc.process([half]);
    expect(half[0][0]).toBe(0.5);
  });

  it("outChannels: how many buses get written, at most two", async () => {
    const one = await makeProcessor({ outChannels: 1 });
    one.proc.append("s", ints(256, 2), 2, 48_000);
    const out = buses(2, 128);
    out[1].fill(UNTOUCHED);
    one.proc.process([out]);
    expect(out[0][0]).toBe(0); // bus 0 written
    expect(out[1][0] === UNTOUCHED).toBe(true); // bus 1 untouched

    const { Processor } = (await load("processor")) as ProcessorModule;
    for (const bad of [undefined, 0, NaN]) {
      const proc = new Processor({
        ctxRate: 48_000,
        outChannels: bad,
        now: () => 0,
      });
      expect(proc.outChannels).toBe(2);
    }
  });

  it("the stale sweep's unit is the clock's: 10 seconds by default (AW4 fixed the vendored unit) — an override is honored", async () => {
    const { STALE_AFTER } = (await load("processor")) as ProcessorModule;
    expect(STALE_AFTER).toBe(10); // AW1–AW3 pinned 10_000 here

    const pin = await makeProcessor();

    pin.proc.append("old", ints(10), 1, 48_000);
    pin.proc.process([buses(2, 128)]);
    pin.setNow(9.5);
    for (let i = 0; i < 400; i++) pin.proc.process([buses(2, 128)]);
    expect(pin.proc.sources.size).toBe(1); // 9.5 s of silence: not yet
    pin.setNow(10.5);
    for (let i = 0; i < 400; i++) pin.proc.process([buses(2, 128)]);
    expect(pin.proc.sources.size).toBe(0);

    // The vendored constant as an override: 10,000 s, as AW1–AW3 saw it.
    const legacy = await makeProcessor({ staleAfter: 10_000 });
    legacy.proc.append("old", ints(10), 1, 48_000);
    legacy.proc.process([buses(2, 128)]);
    legacy.setNow(9_999);
    for (let i = 0; i < 400; i++) legacy.proc.process([buses(2, 128)]);
    expect(legacy.proc.sources.size).toBe(1);
  });
});
