// Amphitheater app-audio worklet — the processor's policies.
//
// Sources by id, a message turned into a source, process() = mix + clamp
// + sweep. Pure — the context rate and the clock are parameters, so vitest
// imports this directly; the entry file is glue. Ours (AW2), MIT like the
// rest of the repo; the design was informed by ventsin's appAudioWorklet,
// used with permission.

import { Source, TARGET_MS } from "./source.js";

/** The stale sweep runs on every Nth process() call. */
export const SWEEP_EVERY = 400;

/**
 * A source silent for longer than this — AND drained — is swept. The unit
 * is `now()`'s, which in the worklet is `currentTime`: SECONDS.
 *
 * The vendored file compared its `staleAfterMs = 10_000` against that
 * clock, so its "10 s" sweep really fired after 10,000 s (2 h 46 m). AW2
 * pinned that as-is pending a ruling; AW4 fixed the unit (ruled
 * 2026-12-27): ten seconds, as the author's name said.
 */
export const STALE_AFTER = 10;

export class Processor {
  /**
   * @param {{ctxRate: number, outChannels?: number, now: () => number,
   *          staleAfter?: number, targetMs?: number}} opts
   *   ctxRate     the AudioContext's sample rate
   *   outChannels how many output buses to fill, at most 2 (default 2)
   *   now         the clock, in seconds
   *   targetMs    the playout target, in ms (default TARGET_MS; 0: none)
   */
  constructor({
    ctxRate,
    outChannels,
    now,
    staleAfter = STALE_AFTER,
    targetMs = TARGET_MS,
  }) {
    this.ctxRate = ctxRate;
    this.outChannels = outChannels || 2; // as the vendored file: 0 or NaN means the default
    this.now = now;
    this.staleAfter = staleAfter;
    this.targetMs = targetMs;
    /** @type {Map<string, Source>} */
    this.sources = new Map();
    this.sweepCounter = 0;
  }

  /**
   * One message from the main thread:
   * `{ sourceId, samples: Float32Array (interleaved), channels, sampleRate }`
   * @param {{sourceId?: string, samples?: Float32Array,
   *          channels?: number, sampleRate?: number}} msg
   */
  onMessage(msg) {
    if (!msg || !msg.samples || !msg.samples.length) return;
    this.append(
      String(msg.sourceId ?? "unknown"),
      msg.samples,
      msg.channels || 2,
      msg.sampleRate || 48000,
    );
  }

  /**
   * @param {string} sourceId
   * @param {Float32Array} samples
   * @param {number} channels
   * @param {number} rate
   */
  append(sourceId, samples, channels, rate) {
    let src = this.sources.get(sourceId);
    if (src && (src.channels !== channels || src.rate !== rate)) {
      // The mix format changed mid-flight (a fresh capture on a recycled
      // node id, say): start over rather than misinterpret the buffer.
      this.sources.delete(sourceId);
      src = undefined;
    }
    if (!src) {
      src = new Source(channels, rate, this.targetMs);
      this.sources.set(sourceId, src);
    }
    // Before the length check: a sub-frame message (fewer samples than
    // channels) still creates the source and refreshes its staleness
    // clock — it just buffers nothing.
    const now = this.now();
    src.lastMsgAt = now;
    const frames = Math.floor(samples.length / channels);
    if (frames === 0) return;
    src.append(samples, frames, now);
  }

  /**
   * Mix every source into outputs[0], clamp, sweep. Always returns true —
   * the node stays alive even with nothing connected.
   * @param {Float32Array[][]} outputs
   * @returns {true}
   */
  process(outputs) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const frames = out[0].length; // 128 (one render quantum)
    const outCh = Math.min(out.length, this.outChannels, 2);
    for (let c = 0; c < outCh; c++) out[c].fill(0);

    const now = this.now();
    for (const src of this.sources.values()) {
      src.render(out, outCh, frames, this.ctxRate, now);
    }

    // Clamp the summed mix into [-1, 1] — simultaneous full-scale sources
    // would otherwise clip downstream anyway, but hard.
    for (let c = 0; c < outCh; c++) {
      const bus = out[c];
      for (let i = 0; i < frames; i++) {
        const v = bus[i];
        if (v > 1) bus[i] = 1;
        else if (v < -1) bus[i] = -1;
      }
    }

    // Sweep sources whose app went silent (PID churn on Windows, recycled
    // node ids on PipeWire) so the map can't grow without bound. One with
    // audio still buffered survives until it drains.
    if (++this.sweepCounter % SWEEP_EVERY === 0) {
      for (const [id, src] of this.sources) {
        if (now - src.lastMsgAt > this.staleAfter && src.drained) {
          this.sources.delete(id);
        }
      }
    }

    return true;
  }
}
