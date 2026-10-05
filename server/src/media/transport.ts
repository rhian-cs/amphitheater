import type { MediaDirection, PeerId } from "@amphi/shared/protocol";
import type { DtlsParameters } from "mediasoup/types";
import type { RoomState } from "./roomState.js";
import type { RouterResource } from "./routerResource.js";
import type { TransportCreated } from "./types.js";

/** Transport ops: at most one send and one recv transport per peer. */

export async function createTransport(
  state: RoomState,
  router: RouterResource,
  roomId: string,
  peerId: PeerId,
  direction: MediaDirection,
): Promise<TransportCreated> {
  const peer = state.peerState(roomId, peerId);

  const hasDirection = [...peer.transports.values()].some(
    (entry) => entry.direction === direction,
  );

  if (hasDirection) return { ok: false, reason: "duplicate-direction" };

  const mediasoupRouter = await router.ensureRouter();
  const transport = await mediasoupRouter.createWebRtcTransport({
    listenIps: router.listenIps,
  });

  // The peer may have left while the transport was being created.
  if (!state.getPeer(roomId, peerId)) {
    transport.close();

    return { ok: false, reason: "peer-gone" };
  }

  peer.transports.set(transport.id, { transport, direction });

  return {
    ok: true,
    transportId: transport.id,
    iceParameters: transport.iceParameters,
    iceCandidates: transport.iceCandidates,
    dtlsParameters: transport.dtlsParameters,
  };
}

/** False = unknown/not-yours transport id; mediasoup errors throw. */
export async function connectTransport(
  state: RoomState,
  roomId: string,
  peerId: PeerId,
  transportId: string,
  dtlsParameters: object,
): Promise<boolean> {
  const entry = state.getPeer(roomId, peerId)?.transports.get(transportId);

  if (!entry) return false;

  // Opaque on the wire, concrete at the mediasoup boundary —
  // mediasoup validates the struct here.
  await entry.transport.connect({
    dtlsParameters: dtlsParameters as DtlsParameters,
  });

  return true;
}
