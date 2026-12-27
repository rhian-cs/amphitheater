/**
 * Test harness for `client/public/app-audio-worklet.js`. The processor
 * had no tests of its own because an AudioWorkletGlobalScope only
 * exists inside a real AudioContext — this stands one in.
 *
 * The four globals the worklet reads as bare identifiers (`sampleRate`,
 * `currentTime`, `AudioWorkletProcessor`, `registerProcessor`) are
 * defined on `globalThis`; the entry is imported by relative path with
 * a cache-busting query, so every load re-evaluates it against fresh
 * globals (vitest keys modules by URL). `registerProcessor` captures
 * the constructor, which the harness hands back typed.
 *
 * Two render modes, because the real thread renders in BURSTS: the
 * device callback runs process() back-to-back N times (PipeWire quantum
 * 1024 → 8 quanta per burst; WASAPI 10 ms → 4 quanta), and port
 * messages only become visible between bursts.
 *
 * - `post()` + `render()` — instant: a message is delivered at once,
 *   then one quantum renders. The model for buffering and mixing.
 * - `schedule()` + `renderBurst()` — realistic: messages wait for the
 *   first burst whose start time has reached theirs. The model for
 *   cadence (tests 7, 17, 34).
 *
 * Time is the browser's: `currentTime = frame / sampleRate`, the frame
 * counter advancing with every rendered quantum (Chrome and Firefox
 * both derive it from the integer frame count), so nothing drifts over
 * a 60 s run. A message scheduled at exactly a burst's start time is
 * delivered before it (≤, with a 1 ns tolerance for float rounding).
 *
 * The clock and the schedule queue belong to the LOAD, not to a
 * processor: several processors on one load share a timeline (fine for
 * instant-mode side-by-sides), but a test that runs independent
 * timelines — one per phase of a sweep — loads the module per timeline.
 *
 * Usage:
 *
 *   const worklet = await loadAudioWorklet(48_000);
 *   const proc = new worklet.Processor({ processorOptions: { channels: 2 } });
 *   worklet.post(proc, { sourceId: "7", samples, channels: 2, sampleRate: 48_000 });
 *   const [l, r] = worklet.render(proc);
 *
 * Restore the globals in `afterEach` (`restoreAudioWorkletGlobals`).
 */

/** One render quantum: 128 frames, the AudioWorklet constant. */
export const RENDER_QUANTUM = 128;

const WORKLET_ENTRY = "../../public/app-audio-worklet.js";

const TIE_TOLERANCE_MS = 1e-9;

export type WorkletMessage = {
  sourceId?: string;
  samples?: Float32Array;
  channels?: number;
  sampleRate?: number;
};

/** What the sweep tests read off a processor — the vendored file and
 * the rewrite both keep the `sources` map and its position fields. */
export type WorkletSourceLike = {
  readPos: number;
  write: number;
  /** Since AW4: the buffered frames, and the drift controller's step
   *  correction (0 with the target off). */
  backlog: number;
  correction: number;
};

export type WorkletPortLike = {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(message: unknown): void;
};

export type WorkletProcessorLike = {
  readonly port: WorkletPortLike;
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  readonly sources: ReadonlyMap<string, WorkletSourceLike>;
};

type ProcessorCtor = new (options?: {
  processorOptions?: { channels?: number; targetMs?: number };
}) => WorkletProcessorLike;

export type AudioWorkletHarness = {
  /** The name the entry registered — pinned once (test 33). */
  readonly name: string;
  readonly ctxRate: number;
  readonly Processor: ProcessorCtor;

  /** Everything any processor of this load posted to the main thread. */
  readonly posted: unknown[];
  /** What process() returned on the latest render — must be true. */
  readonly lastReturn: boolean | undefined;
  /** `currentTime`, in seconds. */
  readonly now: number;

  /** Instant mode: deliver a message to the processor's port now. */
  post(proc: WorkletProcessorLike, message: unknown): void;

  /** Burst mode: queue a message for the first burst starting at or
   *  after `atMs` (milliseconds since the load). */
  schedule(message: WorkletMessage, atMs: number): void;

  /** Render one quantum of `frames` frames into `buses` output buses
   *  (pre-filled with NaN, so a bus the processor fails to clear shows
   *  up as NaN rather than as plausible silence). */
  render(
    proc: WorkletProcessorLike,
    frames?: number,
    buses?: number,
  ): Float32Array[];

  /** Deliver every scheduled message due at the burst's start, then
   *  render `quanta` back-to-back quanta. Returns the concatenated
   *  buses — with nothing scheduled, simply N quanta in one block. */
  renderBurst(
    proc: WorkletProcessorLike,
    quanta: number,
    buses?: number,
  ): Float32Array[];

  /** Move the clock without rendering (the stale sweep reads it). */
  advance(seconds: number): void;
};

const restorers: Array<() => void> = [];

/** Defines a global and returns its undo — restoring the previous
 *  descriptor when there was one, deleting the property when not. */
function setGlobal(name: string, value: unknown): () => void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);

  Object.defineProperty(globalThis, name, {
    value,
    writable: true,
    configurable: true,
    enumerable: false,
  });

  return () => {
    if (previous) Object.defineProperty(globalThis, name, previous);
    else delete (globalThis as Record<string, unknown>)[name];
  };
}

/** Puts every worklet global back the way it was. */
export function restoreAudioWorkletGlobals(): void {
  while (restorers.length) restorers.pop()?.();
}

let loadCounter = 0;

export async function loadAudioWorklet(
  ctxRate = 48_000,
): Promise<AudioWorkletHarness> {
  restoreAudioWorkletGlobals();

  const registered: Array<[string, ProcessorCtor]> = [];
  const posted: unknown[] = [];
  const scheduled: Array<{ message: WorkletMessage; atMs: number }> = [];
  let frame = 0;

  class FakeAudioWorkletProcessor {
    port: WorkletPortLike = {
      onmessage: null,
      postMessage: (message: unknown) => {
        posted.push(message);
      },
    };
  }

  const setClock = (): void => {
    (globalThis as Record<string, unknown>).currentTime = frame / ctxRate;
  };

  restorers.push(
    setGlobal("sampleRate", ctxRate),
    setGlobal("currentTime", 0),
    setGlobal("AudioWorkletProcessor", FakeAudioWorkletProcessor),
    setGlobal("registerProcessor", (name: string, ctor: ProcessorCtor) => {
      registered.push([name, ctor]);
    }),
  );

  loadCounter += 1;
  await import(`${WORKLET_ENTRY}?${loadCounter}`);

  if (registered.length !== 1) {
    throw new Error(
      `expected the worklet to register exactly one processor, got ${registered.length}`,
    );
  }

  const [name, Processor] = registered[0]!;
  let lastReturn: boolean | undefined;

  const post = (proc: WorkletProcessorLike, message: unknown): void => {
    const handler = proc.port.onmessage;

    if (!handler) throw new Error("the processor set no port.onmessage");

    handler({ data: message });
  };

  const render = (
    proc: WorkletProcessorLike,
    frames = RENDER_QUANTUM,
    buses = 2,
  ): Float32Array[] => {
    const outputs: Float32Array[][] = [
      Array.from({ length: buses }, () => new Float32Array(frames).fill(NaN)),
    ];

    lastReturn = proc.process([], outputs);
    frame += frames;
    setClock();

    return outputs[0]!;
  };

  /** Delivers, in schedule order, every message due by `burstMs`. */
  const deliverDueMessages = (
    proc: WorkletProcessorLike,
    burstMs: number,
  ): void => {
    scheduled.sort((a, b) => a.atMs - b.atMs);

    while (scheduled.length && scheduled[0]!.atMs <= burstMs) {
      post(proc, scheduled.shift()!.message);
    }
  };

  return {
    name,
    ctxRate,
    Processor,
    posted,
    get lastReturn() {
      return lastReturn;
    },
    get now() {
      return frame / ctxRate;
    },

    post,

    schedule: (message, atMs) => {
      scheduled.push({ message, atMs });
    },

    render,

    renderBurst: (proc, quanta, buses = 2) => {
      deliverDueMessages(proc, (frame / ctxRate) * 1000 + TIE_TOLERANCE_MS);

      const block: Float32Array[] = Array.from(
        { length: buses },
        () => new Float32Array(quanta * RENDER_QUANTUM),
      );

      for (let q = 0; q < quanta; q++) {
        const quantum = render(proc);

        for (let c = 0; c < buses; c++) {
          block[c]!.set(quantum[c]!, q * RENDER_QUANTUM);
        }
      }

      return block;
    },

    advance: (seconds) => {
      frame += Math.round(seconds * ctxRate);
      setClock();
    },
  } satisfies AudioWorkletHarness;
}

/* Signal helpers ----------------------------------------------------- */

/** Interleaved sine, phase 0 at frame 0. `freq` is one tone for every
 *  channel or one per channel (so L and R can carry distinct content). */
export function sine(
  rate: number,
  freq: number | readonly number[],
  seconds: number,
  channels: number,
  amplitude = 0.5,
): Float32Array {
  const freqs = typeof freq === "number" ? Array(channels).fill(freq) : freq;

  if (freqs.length !== channels) {
    throw new Error(`${channels} channels but ${freqs.length} frequencies`);
  }

  const frames = Math.round(rate * seconds);
  const samples = new Float32Array(frames * channels);

  for (let n = 0; n < frames; n++) {
    for (let c = 0; c < channels; c++) {
      samples[n * channels + c] =
        amplitude * Math.sin((2 * Math.PI * freqs[c]! * n) / rate);
    }
  }

  return samples;
}

/** Interleaved ramp whose value is its own position: frame n reads
 *  n / (frames − 1) — 0 at the start, 1 at the end. A skip or a
 *  startup delay shows as the first output sample's value. */
export function ramp(
  rate: number,
  seconds: number,
  channels: number,
): Float32Array {
  const frames = Math.round(rate * seconds);
  const samples = new Float32Array(frames * channels);

  for (let n = 0; n < frames; n++) {
    const value = n / (frames - 1);

    for (let c = 0; c < channels; c++) samples[n * channels + c] = value;
  }

  return samples;
}

/** Splits interleaved PCM into one array per channel. */
export function deinterleave(
  samples: Float32Array,
  channels: number,
): Float32Array[] {
  const frames = samples.length / channels;

  return Array.from({ length: channels }, (_, c) => {
    const channel = new Float32Array(frames);

    for (let n = 0; n < frames; n++) channel[n] = samples[n * channels + c]!;

    return channel;
  });
}

/** Goertzel magnitude at `freq`. For a sine of amplitude A over a
 *  whole number of cycles this is A · N / 2 — the coherent gain of
 *  whatever preserved the tone, independent of its phase. */
export function goertzel(
  block: Float32Array,
  rate: number,
  freq: number,
): number {
  const coeff = 2 * Math.cos((2 * Math.PI * freq) / rate);
  let s1 = 0;
  let s2 = 0;

  for (const x of block) {
    const s0 = x + coeff * s1 - s2;

    s2 = s1;
    s1 = s0;
  }

  return Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2));
}

export function rms(block: Float32Array): number {
  let sum = 0;

  for (const x of block) sum += x * x;

  return Math.sqrt(sum / block.length);
}

/** The largest absolute sample. */
export function peak(block: Float32Array): number {
  let worst = 0;

  for (const x of block) worst = Math.max(worst, Math.abs(x));

  return worst;
}

/** Blocks of the same bus, end to end. */
export function concat(blocks: readonly Float32Array[]): Float32Array {
  const whole = new Float32Array(blocks.reduce((n, b) => n + b.length, 0));
  let offset = 0;

  for (const block of blocks) {
    whole.set(block, offset);
    offset += block.length;
  }

  return whole;
}

/** 20 · log10(ratio) — for "within ±0.5 dB" assertions. */
export function dB(ratio: number): number {
  return 20 * Math.log10(ratio);
}

/** The largest absolute sample difference; a length mismatch is a
 *  failure in itself, so it throws rather than comparing partially. */
export function maxAbsDiff(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) {
    throw new Error(`length mismatch: ${a.length} vs ${b.length}`);
  }

  let worst = 0;

  for (let i = 0; i < a.length; i++)
    worst = Math.max(worst, Math.abs(a[i]! - b[i]!));

  return worst;
}

/** Upward zero crossings (≤ 0 → > 0) — one per cycle of a sine. */
export function countZeroCrossings(block: Float32Array): number {
  let count = 0;

  for (let i = 1; i < block.length; i++) {
    if (block[i - 1]! <= 0 && block[i]! > 0) count++;
  }

  return count;
}

/** Cycles per second by zero-crossing count — ±1 Hz per second of window. */
export function frequencyOf(block: Float32Array, rate: number): number {
  return (countZeroCrossings(block) * rate) / block.length;
}

/** The largest step between consecutive samples — a dropout, a skip
 *  or a re-anchor jump shows up here even when RMS barely moves. */
export function maxStep(block: Float32Array): number {
  let worst = 0;

  for (let i = 1; i < block.length; i++) {
    worst = Math.max(worst, Math.abs(block[i]! - block[i - 1]!));
  }

  return worst;
}

/** Trailing frames where every bus is exactly zero — what an underrun
 *  leaves at the end of a burst. A live signal never ends in a run of
 *  exact zeros, so this counts the underrun's silent frames. */
export function trailingSilence(buses: readonly Float32Array[]): number {
  let count = 0;

  for (let i = buses[0]!.length - 1; i >= 0; i--) {
    if (buses.some((bus) => bus[i] !== 0)) break;

    count++;
  }

  return count;
}

/** Index of the last nonzero sample (−1 when all zero): the length a
 *  signal rendered before an underrun silenced it. */
export function lastNonzeroIndex(block: Float32Array): number {
  for (let i = block.length - 1; i >= 0; i--) {
    if (block[i] !== 0) return i;
  }

  return -1;
}
