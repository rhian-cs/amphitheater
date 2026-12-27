// Amphitheater app-audio worklet — the entry (glue only).
//
// The main thread posts PCM per tapped application:
//   { sourceId, samples: Float32Array (interleaved), channels, sampleRate }
// Each source keeps its own buffer and is rate-converted (linear
// interpolation) to the AudioContext rate and channel-mapped to stereo
// while process() sums every source into the output buses — the output
// feeds a MediaStreamDestination → a WebRTC track.
//
// The work lives in ./app-audio/ as pure ES modules with no worklet
// globals, so vitest imports them directly: processor.js owns the policies
// (backpressure, re-anchor, clamp, the stale sweep), source.js one tapped
// app, ring.js its buffer, downmix.js the channel map. Static imports
// resolve against this file's URL, which `addModule()` loaded.
//
// Ours (AW2, 2026-12-27) — not vendored; MIT like the rest of the repo.
// Design informed by ventsin's appAudioWorklet, used with permission.

import { Processor } from "./app-audio/processor.js";

class AmphitheaterAppAudioProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.processor = new Processor({
      ctxRate: sampleRate, // AudioWorkletGlobalScope — the context rate
      outChannels:
        options &&
        options.processorOptions &&
        options.processorOptions.channels,
      targetMs:
        options &&
        options.processorOptions &&
        options.processorOptions.targetMs,
      now: () => currentTime, // read at call time: the clock moves between quanta
    });
    this.sources = this.processor.sources;
    this.port.onmessage = (e) => this.processor.onMessage(e.data);
  }

  process(_inputs, outputs) {
    return this.processor.process(outputs);
  }
}

registerProcessor("amphitheater-app-audio", AmphitheaterAppAudioProcessor);
