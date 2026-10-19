import type { MediaDirection, MediaKind, PeerId } from "@amphi/shared/protocol";
// mediasoup 3.28 ships all types under a namespace subpath — the
// package root exports runtime values only.
import type {
  Consumer,
  DtlsParameters,
  IceCandidate,
  IceParameters,
  Producer,
  RtpParameters,
  TransportListenIp,
  WebRtcTransport,
} from "mediasoup/types";

/**
 * Shared shapes for the media SFU package (`src/media/`): one state
 * machine split by concern — `routerResource.ts` (the mediasoup
 * process), `roomState.ts` (bookkeeping maps), the op files
 * (`transport.ts`/`produce.ts`/`consume.ts`/`teardown.ts`), and
 * `index.ts` (composition). Everything here is socket-blind:
 * outcomes and teardown results, never frames.
 */

export type PeerTransport = {
  transport: WebRtcTransport;
  direction: MediaDirection;
};

/** A registered producer: the mediasoup object plus the share
 * metadata it was declared with (viewer-facing, nothing enforces it). */
export type PeerProducer = {
  producer: Producer;
  targetFps?: number;
};

export type MediaPeer = {
  /** At most one per direction — the transport op enforces it. */
  transports: Map<string, PeerTransport>;
  /** At most one producer per kind — the produce op enforces it. */
  producers: Map<string, PeerProducer>;
  /** At most one consumer per producer — the consume op enforces it. */
  consumers: Map<string, Consumer>;
};

export type MediaOptions = {
  /** ICE listen/announced pairs — one per address family for
   * dual-stack (resolved + validated from env by listenIps.ts).
   * Default [{ ip: "127.0.0.1" }] (dev-safe); containers set
   * wildcards + announced public addresses. */
  listenIps?: TransportListenIp[];
  /** RTC UDP port range handed to the worker. Defaults 40000–40100
   * (firewall-friendly; ~2 ports per peer) — single truth in
   * rtcPorts.ts, which routerResource falls back to. */
  rtcMinPort?: number;
  rtcMaxPort?: number;
  /** Fired when the lazy worker actually spawns (logging hook). */
  onWorkerSpawn?: () => void;
  /** Fired when the worker dies unexpectedly — restart territory. */
  onWorkerDied?: (error: Error) => void;
};

export type TransportCreated =
  | {
      ok: true;
      transportId: string;
      iceParameters: IceParameters;
      iceCandidates: IceCandidate[];
      dtlsParameters: DtlsParameters;
    }
  | { ok: false; reason: "duplicate-direction" | "peer-gone" };

export type ProduceOutcome =
  | { ok: true; producerId: string }
  | {
      ok: false;
      reason:
        "unknown-transport" | "wrong-direction" | "kind-taken" | "peer-gone";
    };

export type ConsumeOutcome =
  | {
      ok: true;
      consumerId: string;
      kind: MediaKind;
      rtpParameters: RtpParameters;
    }
  | {
      ok: false;
      reason:
        | "unknown-transport"
        | "wrong-direction"
        | "unknown-producer"
        | "not-consumable"
        | "peer-gone";
    };

/**
 * What a teardown closed, so the signaling layer can announce it:
 * `closedProducers` ids → room-wide `producer-closed` frames;
 * `closedConsumers` → per-owner `consumer-closed` frames.
 */
export type MediaTeardown = {
  closedProducers: string[];
  closedConsumers: { ownerPeerId: PeerId; consumerId: string }[];
};

export const EMPTY_TEARDOWN: MediaTeardown = {
  closedProducers: [],
  closedConsumers: [],
};
