"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AudioCapture = void 0;
/**
 * @relay/audio — selective application-audio capture (native addon wrapper).
 *
 * Taps specific applications' audio non-invasively (PipeWire on Linux, WASAPI
 * process loopback on Windows) and exposes it as interleaved Float32 PCM. The
 * native addon (loaded by ./loader) is N-API, so a single prebuilt per platform
 * serves every Node/Electron version.
 */
const loader_js_1 = require("./loader.js");
const native = (0, loader_js_1.loadNative)();
/**
 * One capture session. Call {@link start}, then {@link setSelected} to tap
 * specific sources (non-invasive — tapped apps keep playing to the speakers).
 */
class AudioCapture {
    engine;
    dataHandlers = new Set();
    sourceHandlers = new Set();
    errorHandlers = new Set();
    sources = [];
    running = false;
    constructor() {
        this.engine = new native.AudioEngine();
    }
    /** Connect to the audio system and begin emitting "sources" as app audio appears/leaves. */
    start() {
        if (this.running)
            return true;
        const ok = this.engine.start((sourceId, samples, channels, sampleRate) => {
            const frame = { sourceId, samples, channels, sampleRate };
            for (const h of this.dataHandlers) {
                try {
                    h(frame);
                }
                catch (e) {
                    console.error("[audio] data handler threw:", e);
                }
            }
        }, (sources) => {
            this.sources = sources;
            for (const h of this.sourceHandlers) {
                try {
                    h(sources);
                }
                catch (e) {
                    console.error("[audio] sources handler threw:", e);
                }
            }
        }, (msg) => {
            const err = new Error(msg);
            for (const h of this.errorHandlers) {
                try {
                    h(err);
                }
                catch {
                    /* swallow */
                }
            }
        });
        this.running = ok;
        return ok;
    }
    stop() {
        if (!this.running)
            return;
        this.engine.stop();
        this.running = false;
    }
    listSources() {
        // Prefer the live snapshot maintained from events.
        const live = this.sources;
        return live.length > 0 ? live : this.engine.listSources();
    }
    /** Tap exactly these sources. Pass [] to un-tap everything. */
    setSelected(ids) {
        this.engine.setSelected(ids);
    }
    on(event, cb) {
        const set = event === "data"
            ? this.dataHandlers
            : event === "sources"
                ? this.sourceHandlers
                : this.errorHandlers;
        set.add(cb);
        return () => {
            set.delete(cb);
        };
    }
}
exports.AudioCapture = AudioCapture;
