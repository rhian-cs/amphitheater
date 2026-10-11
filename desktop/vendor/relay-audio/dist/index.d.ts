/** A capturable application audio source. */
export interface AudioSource {
    /** Platform source id as a string (PipeWire node global id, or the Windows PID). */
    id: string;
    /** Application name. */
    name: string;
    /** Owning process id, or 0 if unknown. */
    pid: number;
    kind: "application";
}
/** One chunk of interleaved Float32 PCM (L,R,L,R,…) from a tapped source. */
export interface AudioFrame {
    sourceId: string;
    samples: Float32Array;
    channels: number;
    sampleRate: number;
}
export type CaptureEvent = "data" | "sources" | "error";
/**
 * One capture session. Call {@link start}, then {@link setSelected} to tap
 * specific sources (non-invasive — tapped apps keep playing to the speakers).
 */
export declare class AudioCapture {
    private readonly engine;
    private readonly dataHandlers;
    private readonly sourceHandlers;
    private readonly errorHandlers;
    private sources;
    private running;
    constructor();
    /** Connect to the audio system and begin emitting "sources" as app audio appears/leaves. */
    start(): boolean;
    stop(): void;
    listSources(): AudioSource[];
    /** Tap exactly these sources. Pass [] to un-tap everything. */
    setSelected(ids: string[]): void;
    on(event: "data", cb: (f: AudioFrame) => void): () => void;
    on(event: "sources", cb: (s: AudioSource[]) => void): () => void;
    on(event: "error", cb: (e: Error) => void): () => void;
}
