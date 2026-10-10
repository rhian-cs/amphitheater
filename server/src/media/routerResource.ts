import * as mediasoup from "mediasoup";
import type {
  RtpCapabilities,
  RtpCodecCapability,
  Router,
  TransportListenIp,
  Worker,
} from "mediasoup/types";
import type { MediaOptions } from "./types.js";

/**
 * The mediasoup process lifecycle: ONE worker and ONE router for the
 * whole process — homelab scale (a handful of rooms, a sharer each);
 * multi-worker load spreading is a later, measured decision, not a
 * default. The worker is an OS subprocess, so it spawns lazily on
 * first media use: an idle server, and every test suite that never
 * shares, pays nothing.
 */

/**
 * Opus + VP8: mediasoup's defaults. VP8 is codec-universal in
 * browsers and hardware-independent — exactly what screen-from-any-
 * machine to any-machine needs. Deeper negotiation (H264/VP9,
 * simulcast) waits for a reason to exist.
 */
const MEDIA_CODECS: RtpCodecCapability[] = [
  {
    kind: "audio",
    mimeType: "audio/opus",
    preferredPayloadType: 111,
    clockRate: 48_000,
    channels: 2,
  },
  {
    kind: "video",
    mimeType: "video/VP8",
    preferredPayloadType: 96,
    clockRate: 90_000,
  },
];

export type RouterResource = ReturnType<typeof createRouterResource>;

export function createRouterResource(opts: MediaOptions) {
  const listenIp = opts.listenIp ?? "127.0.0.1";
  const announcedIp = opts.announcedIp;

  // Where every transport of this router binds ICE.
  const listenIps: TransportListenIp[] = [
    { ip: listenIp, ...(announcedIp ? { announcedIp } : {}) },
  ];

  // The worker/router spawn chain; null until first media use.
  let workerPromise: Promise<Worker> | null = null;
  let routerPromise: Promise<Router> | null = null;

  // The resolved worker once it exists, for vitals reads; nulled on
  // death and close so the admin pane never sees a dead handle.
  let activeWorker: Worker | null = null;

  function spawnWorker(): Promise<Worker> {
    const workerSettings = {
      ...(opts.rtcMinPort !== undefined ? { rtcMinPort: opts.rtcMinPort } : {}),
      ...(opts.rtcMaxPort !== undefined ? { rtcMaxPort: opts.rtcMaxPort } : {}),
    };
    const promise = mediasoup.createWorker(workerSettings).then((worker) => {
      worker.on("died", (error: Error) => {
        // A dead worker means restart-the-server; nulling the promises
        // at least keeps the next attempt honest until that happens.
        opts.onWorkerDied?.(error);

        if (workerPromise === promise) {
          workerPromise = null;
          routerPromise = null;
          activeWorker = null;
        }
      });

      if (!worker.closed) activeWorker = worker;

      opts.onWorkerSpawn?.();

      return worker;
    });

    return promise;
  }

  /** Resolves once the worker and router exist, creating them if needed. */
  async function ensureRouter(): Promise<Router> {
    workerPromise ??= spawnWorker();
    routerPromise ??= workerPromise.then((worker) =>
      worker.createRouter({ mediaCodecs: MEDIA_CODECS }),
    );

    return routerPromise;
  }

  return {
    ensureRouter,

    /** Router caps for `get-router-capabilities`. */
    async capabilities(): Promise<RtpCapabilities> {
      return (await ensureRouter()).rtpCapabilities;
    },

    listenIps,

    /** Shuts the worker down (app close); router dies with it. */
    close(): void {
      void workerPromise
        ?.then((worker) => {
          if (!worker.closed) worker.close();
        })
        .catch(() => {})
        .finally(() => {
          activeWorker = null;
        });
    },

    /** The live worker for vitals reads; null while media idles. */
    currentWorker(): Worker | null {
      return activeWorker;
    },
  };
}
