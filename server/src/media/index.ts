import type { MediaKind, PeerId, ProducerView } from "@amphi/shared/protocol";
import type { Worker } from "mediasoup/types";
import { consume, stopConsume } from "./consume.js";
import { produce, stopProduce } from "./produce.js";
import { createRoomState } from "./roomState.js";
import { createRouterResource } from "./routerResource.js";
import { removePeer, closeRoom } from "./teardown.js";
import { connectTransport, createTransport } from "./transport.js";
import type {
  ConsumeOutcome,
  MediaOptions,
  MediaTeardown,
  ProduceOutcome,
  StoppedProducer,
  TransportCreated,
  TransportSpec,
} from "./types.js";

/**
 * The media SFU behind room signaling (task 4a). Shape decisions live
 * with the pieces that enforce them: one lazy worker + one router in
 * `routerResource.ts`, per-peer and per-share caps in the op files. The
 * package is
 * socket-blind throughout — methods return plain outcomes, teardown
 * methods RETURN what closed — so the signaling layer
 * (`src/mediaSignaling/`) can do the fan-out; sockets stay with the
 * socket owner.
 */
export function createMedia(opts: MediaOptions = {}) {
  const state = createRoomState();
  const router = createRouterResource(opts);

  return {
    routerCapabilities: () => router.capabilities(),

    createTransport: (
      roomId: string,
      peerId: PeerId,
      spec: TransportSpec,
    ): Promise<TransportCreated> =>
      createTransport(state, router, roomId, peerId, spec),

    connectTransport: (
      roomId: string,
      peerId: PeerId,
      transportId: string,
      dtlsParameters: object,
    ): Promise<boolean> =>
      connectTransport(state, roomId, peerId, transportId, dtlsParameters),

    produce: (
      roomId: string,
      peerId: PeerId,
      transportId: string,
      kind: MediaKind,
      rtpParameters: object,
      targetFps?: number,
    ): Promise<ProduceOutcome> =>
      produce(
        state,
        roomId,
        peerId,
        transportId,
        kind,
        rtpParameters,
        targetFps,
      ),

    stopProduce: (
      roomId: string,
      peerId: PeerId,
      producerId: string,
    ): StoppedProducer | null => stopProduce(state, roomId, peerId, producerId),

    consume: (
      roomId: string,
      peerId: PeerId,
      transportId: string,
      producerId: string,
      rtpCapabilities: object,
    ): Promise<ConsumeOutcome> =>
      consume(
        state,
        router,
        roomId,
        peerId,
        transportId,
        producerId,
        rtpCapabilities,
      ),

    stopConsume: (
      roomId: string,
      peerId: PeerId,
      consumerId: string,
    ): boolean => stopConsume(state, roomId, peerId, consumerId),

    removePeer: (roomId: string, peerId: PeerId): MediaTeardown =>
      removePeer(state, roomId, peerId),

    closeRoom: (roomId: string): void => closeRoom(state, roomId),

    listProducers: (roomId: string): ProducerView[] =>
      state.listProducers(roomId),

    /** Read-only transport walk — the network sampler's view. */
    forEachTransport: state.forEachTransport,

    close: (): void => router.close(),

    /** The live worker for vitals; null while media idles. */
    currentWorker: (): Worker | null => router.currentWorker(),
  };
}

export type Media = ReturnType<typeof createMedia>;
export type {
  ConsumeOutcome,
  MediaOptions,
  MediaTeardown,
  ProduceOutcome,
  StoppedProducer,
  TransportCreated,
} from "./types.js";
