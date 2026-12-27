// Amphitheater app-audio worklet — one tapped application.
//
// A source owns its ring, its rate and channel count, the time of its
// last message, and the one policy that acts on a fresh append: the
// backpressure cap. Pure — no worklet globals. Ours (AW2), MIT like the
// rest of the repo.

import { Ring, ringCapacity } from "./ring.js";
import { downmixGains } from "./downmix.js";

/** Backlog beyond this (seconds of SOURCE audio) is an overflow. */
export const BACKLOG_CAP_S = 1.5;

/** ... and an overflow skips forward to this much backlog. */
export const SKIP_TO_S = 0.25;

/**
 * Ring size: above the cap, so a single message can never evict data the
 * cap would have kept. 2 s costs 1 MB per stereo 48 kHz source.
 */
export const RING_SECONDS = 2;

export class Source {
  /**
   * @param {number} channels
   * @param {number} rate      the source's sample rate
   */
  constructor(channels, rate) {
    this.channels = channels;
    this.rate = rate;
    this.ring = new Ring(channels, ringCapacity(rate, RING_SECONDS));
    this.gains = downmixGains(channels);
    this.lastMsgAt = 0;
  }

  /** Fractional read cursor, in source frames. */
  get readPos() {
    return this.ring.readPos;
  }

  /** Frames appended since the source began (or last drained). */
  get write() {
    return this.ring.write;
  }

  get backlog() {
    return this.ring.backlog;
  }

  /** Nothing left to play. */
  get drained() {
    return this.ring.readPos >= this.ring.write;
  }

  /**
   * Append interleaved frames, then apply the cap: a backlog beyond
   * BACKLOG_CAP_S means the consumer stalled or the clock ratio is off —
   * skip forward to SKIP_TO_S so latency stays bounded instead of growing.
   * (Steady-state the rates match after conversion and this never fires.)
   * @param {Float32Array} samples
   * @param {number} frames
   */
  append(samples, frames) {
    this.ring.append(samples, frames);
    if (this.ring.backlog > this.rate * BACKLOG_CAP_S) {
      this.ring.skipTo(this.rate * SKIP_TO_S);
    }
  }

  /**
   * Mix up to `frames` output frames into the buses.
   * @param {Float32Array[]} buses
   * @param {number} outCh
   * @param {number} frames
   * @param {number} ctxRate   the context's rate: step = rate / ctxRate
   */
  render(buses, outCh, frames, ctxRate) {
    this.ring.fill(buses, this.gains, outCh, frames, this.rate / ctxRate);
  }
}
