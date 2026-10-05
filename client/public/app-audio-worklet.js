// Vendored from the upstream Relay project's webapp
// (webapp/public/appAudioWorklet.js) — see desktop/src/relay/ATTRIBUTION.md.
// Unmodified except for this header.
// Relay app-audio injection worklet.
//
// The main thread posts PCM frames per captured application:
//   { sourceId, samples: Float32Array (interleaved), channels, sampleRate }
// Each source keeps its own buffer and is rate-converted (linear
// interpolation) to the AudioContext rate and channel-mapped to stereo while
// process() sums every source into the output buses — the output feeds a
// MediaStreamDestination → a WebRTC track.
//
// Why per-source state: sources legitimately differ in sample rate and
// channel count (each Windows process-loopback capture runs at its own mix
// format; PipeWire taps are converted to 48k by the graph). Draining them
// through one shared FIFO at a fixed 48k stereo starved any source that
// wasn't exactly 48k stereo (a 44.1k source underruns ~9% of the time, a
// mono source ~54% — heard as extreme choppiness) and overflowed whenever
// several sources played at once.
//
// Backpressure: each source caps its backlog (~1.5s); on overflow the read
// cursor jumps forward to ~0.25s of backlog — a one-off skip bounds latency
// instead of accumulating it. Underruns contribute silence and re-anchor the
// cursor at the write head, so playback resumes from live data.

class RelayAppAudioProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.outChannels =
      (options && options.processorOptions && options.processorOptions.channels) || 2;
    /** @type {Map<string, {channels:number, rate:number, buf:Float32Array, write:number, readPos:number, lastMsgAt:number}>} */
    this.sources = new Map();
    this.ctxRate = sampleRate; // AudioWorkletGlobalScope — the context rate
    this.staleAfterMs = 10_000;
    this.sweepCounter = 0;

    this.port.onmessage = (e) => {
      const msg = e.data;
      if (!msg || !msg.samples || !msg.samples.length) return;
      this._append(
        String(msg.sourceId ?? "unknown"),
        msg.samples,
        msg.channels || 2,
        msg.sampleRate || 48000,
      );
    };
  }

  _source(sourceId, channels, rate) {
    let src = this.sources.get(sourceId);
    if (src && (src.channels !== channels || src.rate !== rate)) {
      // Mix format changed mid-flight (shouldn't happen — fresh activation
      // per capture) — start over rather than misinterpret the buffer.
      this.sources.delete(sourceId);
      src = undefined;
    }
    if (!src) {
      src = { channels, rate, buf: new Float32Array(channels * 8192), write: 0, readPos: 0, lastMsgAt: currentTime };
      this.sources.set(sourceId, src);
    }
    return src;
  }

  _append(sourceId, samples, channels, rate) {
    const src = this._source(sourceId, channels, rate);
    src.lastMsgAt = currentTime;

    const frames = Math.floor(samples.length / channels);
    if (frames === 0) return;

    // Grow / compact so the chunk fits.
    const needed = src.write + frames;
    if (needed * channels > src.buf.length) {
      const drop = Math.max(0, Math.floor(src.readPos) - 1); // keep the interp window
      if (drop > 0) {
        src.buf.copyWithin(0, drop * channels, src.write * channels);
        src.write -= drop;
        src.readPos = Math.max(0, src.readPos - drop);
      }
      if ((src.write + frames) * channels > src.buf.length) {
        const grown = new Float32Array(Math.max(src.buf.length * 2, (src.write + frames) * channels));
        grown.set(src.buf.subarray(0, src.write * channels));
        src.buf = grown;
      }
    }
    src.buf.set(samples.subarray(0, frames * channels), src.write * channels);
    src.write += frames;

    // Backpressure: backlog beyond ~1.5s means the consumer stalled or the
    // clock ratio estimate is off — skip forward to ~0.25s so latency stays
    // bounded. (Steady-state the producer/consumer rates match after
    // conversion and this never triggers.)
    const backlog = src.write - src.readPos;
    const cap = src.rate * 1.5;
    if (backlog > cap) {
      src.readPos = src.write - src.rate * 0.25;
    }
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const frames = out[0].length; // 128 (one render quantum)
    const outCh = Math.min(out.length, this.outChannels, 2);
    for (let c = 0; c < outCh; c++) out[c].fill(0);

    for (const src of this.sources.values()) {
      const step = src.rate / this.ctxRate;
      const ch = src.channels;

      for (let i = 0; i < frames; i++) {
        const i0 = Math.floor(src.readPos);
        if (i0 >= src.write) break; // underrun — silence for the rest
        const i1 = Math.min(i0 + 1, src.write - 1); // hold last frame at the edge
        const frac = src.readPos - i0;
        const base0 = i0 * ch;
        const base1 = i1 * ch;
        for (let c = 0; c < outCh; c++) {
          const s0 = src.buf[base0 + (ch > 1 ? c : 0)];
          const s1 = src.buf[base1 + (ch > 1 ? c : 0)];
          out[c][i] += s0 + (s1 - s0) * frac;
        }
        src.readPos += step;
      }
      if (src.readPos > src.write) src.readPos = src.write;
    }

    // Clamp the summed mix into [-1, 1] — simultaneous full-scale sources
    // would otherwise clip downstream anyway, but hard.
    for (let c = 0; c < outCh; c++) {
      const ch = out[c];
      for (let i = 0; i < frames; i++) {
        const v = ch[i];
        if (v > 1) ch[i] = 1;
        else if (v < -1) ch[i] = -1;
      }
    }

    // Sweep sources whose app went silent (PID churn on Windows, recycled
    // node ids on PipeWire) so the map can't grow without bound.
    if (++this.sweepCounter % 400 === 0) {
      const now = currentTime;
      for (const [id, src] of this.sources) {
        if (now - src.lastMsgAt > this.staleAfterMs && src.readPos >= src.write) {
          this.sources.delete(id);
        }
      }
    }

    return true;
  }
}

registerProcessor("relay-app-audio", RelayAppAudioProcessor);
