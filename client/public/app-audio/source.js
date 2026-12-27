// Amphitheater app-audio worklet — one tapped application.
//
// A source owns its ring, its rate and channel count, the time of its
// last message, and the policies that act on it: the backpressure cap on
// an append, and since AW4 the playout target — a cushion of audio held
// before and during playback, with a drift controller keeping it there.
// Pure — no worklet globals. Ours (AW2), MIT like the rest of the repo.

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

/**
 * The playout target (AW-D2): audio held before playback, ~2 packets of
 * the Audio Layer's 10 ms — the cushion that absorbs arrival jitter and
 * the main thread's. Its price is +40 ms of latency, once per source.
 * 0 switches the target and the controller off (AW2/AW3 behavior).
 */
export const TARGET_MS = 40;

/**
 * The drift controller: proportional on the smoothed fill error. Each
 * quantum, correction = GAIN × fill / target, capped at ±0.1 % — the
 * step nudge Firefox's own drift controller allows itself. A fill 10 %
 * over the target asks for 0.2 %, so the cap binds for large errors and
 * the loop is linear near the target: with 128 frames consumed a
 * quantum, its time constant is target / (128 × GAIN) ≈ 2 s. The
 * steady-state offset under a 100 ppm drift is 100 ppm / GAIN = 0.5 % of
 * the target — half a millisecond.
 */
export const CONTROLLER_GAIN = 0.02;
export const MAX_CORRECTION = 0.001;
/** The fill error is smoothed over this many quanta (8 ≈ 21 ms): the
 *  sawtooth of a packet landing every 37.5 quanta otherwise wobbles
 *  the step by more than the drift it is hunting. */
export const FILL_SMOOTHING = 8;

export class Source {
  /**
   * @param {number} channels
   * @param {number} rate      the source's sample rate
   * @param {number} targetMs  the playout target, in ms (0: none)
   */
  constructor(channels, rate, targetMs = TARGET_MS) {
    this.channels = channels;
    this.rate = rate;
    this.targetMs = targetMs;
    /** The target in source frames (what the ring counts). */
    this.targetFrames = (targetMs / 1000) * rate;
    this.ring = new Ring(channels, ringCapacity(rate, RING_SECONDS));
    this.gains = downmixGains(channels);
    this.lastMsgAt = 0;

    // The gate: playout waits until this much is buffered — or the first
    // packet has waited this long, so a short burst still plays.
    this.started = false;
    this.gateAt = null;

    // The controller's state: the step correction and the smoothed fill.
    // The fill starts unmeasured: the first sample IS the fill — starting
    // it at "zero error" would read a source that opens under its target
    // as over it for a few quanta and push the wrong way (AW4, found by
    // the module tests).
    this.correction = 0;
    this.fill = null;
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
   * @param {number} now   the clock, in seconds: the gate's first packet
   */
  append(samples, frames, now) {
    this.ring.append(samples, frames);
    if (this.ring.backlog > this.rate * BACKLOG_CAP_S) {
      this.ring.skipTo(this.rate * SKIP_TO_S);
    }
    if (!this.started && this.gateAt === null) this.gateAt = now;
  }

  /**
   * The step this quantum: rate / ctxRate, nudged by the controller.
   * @param {number} ctxRate
   */
  stepFor(ctxRate) {
    return (this.rate / ctxRate) * (1 + this.correction);
  }

  /**
   * Mix up to `frames` output frames into the buses, behind the gate.
   * @param {Float32Array[]} buses
   * @param {number} outCh
   * @param {number} frames
   * @param {number} ctxRate   the context's rate: step = rate / ctxRate
   * @param {number} now       the clock, in seconds
   */
  render(buses, outCh, frames, ctxRate, now) {
    if (!this.started) {
      if (!this.open(now)) return; // held: silence
      this.started = true;
    }

    this.ring.fill(buses, this.gains, outCh, frames, this.stepFor(ctxRate));

    if (this.drained) {
      // The re-anchor pulled the cursor home; after a drain the gate
      // closes again so the cushion re-forms before playback resumes.
      this.started = false;
      this.gateAt = null;
      this.fill = null;
      this.correction = 0;
      return;
    }

    this.control();
  }

  /**
   * The gate: open once the target is buffered, or the first packet has
   * waited the target's worth (a short burst plays, 40 ms late). A
   * source with no target is always open.
   */
  open(now) {
    if (this.targetFrames === 0) return this.ring.backlog > 0;
    const held = this.ring.backlog;
    return (
      held >= this.targetFrames ||
      (held > 0 && now - this.gateAt >= this.targetMs / 1000)
    );
  }

  /** The drift controller, once per quantum: nudge the step toward the
   *  target fill, within the cap. */
  control() {
    if (this.targetFrames === 0) return; // no target, no controller
    const error = this.ring.backlog - this.targetFrames;
    if (this.fill === null) this.fill = error;
    else this.fill += (error - this.fill) / FILL_SMOOTHING;
    const ask = (CONTROLLER_GAIN * this.fill) / this.targetFrames;
    this.correction = Math.max(-MAX_CORRECTION, Math.min(MAX_CORRECTION, ask));
  }
}
