// Amphitheater app-audio worklet — per-source ring buffer.
//
// A power-of-two Float32Array with monotonic frame cursors: no growth, no
// compaction, no frames-vs-samples indexing. Pure — no worklet globals;
// the rate and the time are the caller's. Ours (AW2), MIT like the rest
// of the repo; the design was informed by ventsin's appAudioWorklet,
// used with permission (credit in the entry file).

export class Ring {
  /**
   * @param {number} channels  interleaved layout: frame f holds channels
   *                            f * channels .. f * channels + channels - 1
   * @param {number} capacity   frames, a power of two (see ringCapacity)
   */
  constructor(channels, capacity) {
    this.channels = channels;
    this.capacity = capacity;
    this.mask = capacity - 1;
    this.data = new Float32Array(channels * capacity);
    // Logical cursors, in frames, relative to `origin`. They only ever move
    // forward between drains; at an exact drain both go home (rebase), so a
    // just-in-time source — which drains at every burst — never lets the
    // fractional cursor grow large enough to lose precision.
    this.write = 0;
    this.readPos = 0;
    // The physical slot holding logical frame 0; moves at a rebase.
    this.origin = 0;
  }

  /** Seconds of audio written but not yet read. */
  get backlog() {
    return this.write - this.readPos;
  }

  /**
   * Append `frames` interleaved frames, wrapping over the oldest data.
   * A message longer than the ring keeps only its last `capacity` frames
   * — the rest would be overwritten by its own tail. The caller
   * guarantees the capacity covers what its policy keeps (the backpressure
   * cap in source.js), so whatever is overwritten was going to be
   * skipped anyway.
   * @param {Float32Array} samples
   * @param {number} frames
   */
  append(samples, frames) {
    const ch = this.channels;
    const drop = Math.max(0, frames - this.capacity); // frames no slot survives for
    const count = frames - drop;
    // Logical frame j of the message lives at slot (start + j) & mask.
    const start = (this.origin + this.write + drop) & this.mask;
    const first = Math.min(count, this.capacity - start);
    this.data.set(samples.subarray(drop * ch, (drop + first) * ch), start * ch);
    if (first < count) {
      this.data.set(samples.subarray((drop + first) * ch, frames * ch), 0);
    }
    this.write += frames;
  }

  /**
   * Jump the read cursor so `backlog` frames remain — the skip-on-overflow.
   * @param {number} backlog
   */
  skipTo(backlog) {
    this.readPos = this.write - backlog;
  }

  /**
   * Read up to `frames` output frames into the output buses, linearly
   * interpolated at `step` source frames per output frame and mixed by
   * `gains` (per input channel: [left, right]). Adds into the buses —
   * the caller zeroes them. Runs dry → the rest is silence and the cursor
   * re-anchors at the write head, so the next append plays from its own
   * start: nothing replayed, nothing skipped.
   *
   * @param {Float32Array[]} buses   output buses; buses[0] is left
   * @param {number[][]} gains       from downmix.js, one row per channel
   * @param {number} outCh           how many of the buses to write (≤ 2)
   * @param {number} frames
   * @param {number} step            source frames per output frame
   */
  fill(buses, gains, outCh, frames, step) {
    const { data, mask } = this;
    const write = this.write;
    let readPos = this.readPos;
    for (let i = 0; i < frames; i++) {
      const i0 = Math.floor(readPos);
      if (i0 >= write) break; // underrun — silence for the rest
      const i1 = Math.min(i0 + 1, write - 1); // hold the last frame at the edge
      const frac = readPos - i0;
      const base0 = ((this.origin + i0) & mask) * this.channels;
      const base1 = ((this.origin + i1) & mask) * this.channels;
      for (let k = 0; k < this.channels; k++) {
        const g = gains[k];
        const toLeft = outCh > 0 && g[0] !== 0;
        const toRight = outCh > 1 && g[1] !== 0;
        if (!toLeft && !toRight) continue; // a channel nobody hears
        const s0 = data[base0 + k];
        const s1 = data[base1 + k];
        const v = s0 + (s1 - s0) * frac;
        if (toLeft) buses[0][i] += v * g[0];
        if (toRight) buses[1][i] += v * g[1];
      }
      readPos += step;
    }
    // The re-anchor: never read past what has been written.
    if (readPos > write) readPos = write;
    this.readPos = readPos;
    if (readPos === write) this.rebase();
  }

  /** Both cursors sit at the write head: start the logical count over. */
  rebase() {
    this.origin = (this.origin + this.write) & this.mask;
    this.write = 0;
    this.readPos = 0;
  }
}

/**
 * Ring capacity for a source rate: the next power of two at or above
 * RING_SECONDS of frames.
 * @param {number} rate
 * @param {number} ringSeconds
 * @returns {number}
 */
export function ringCapacity(rate, ringSeconds) {
  let capacity = 1;
  while (capacity < rate * ringSeconds) capacity *= 2;
  return capacity;
}
