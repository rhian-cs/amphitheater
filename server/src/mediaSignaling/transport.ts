import type {
  ConnectTransportMessage,
  CreateTransportMessage,
} from "@amphi/shared/protocol";
import type { SignalContext } from "./context.js";
import { reply } from "./context.js";

/** Transport-setup frames: create-transport and its DTLS handshake. */

export async function onCreateTransport(
  ctx: SignalContext,
  message: CreateTransportMessage,
): Promise<void> {
  // The parsed frame is the spec: a send carries its share id, a recv
  // never does (the parser saw to it).
  const result = await ctx.media.createTransport(
    ctx.roomId,
    ctx.peerId,
    message,
  );

  if (!result.ok) {
    if (result.reason === "duplicate-direction") {
      reply(ctx, { type: "error", code: "already-shared" });
    } else if (result.reason === "share-limit") {
      reply(ctx, { type: "error", code: "share-limit-reached" });
    }

    // peer-gone: the socket is dying; nothing to say.
    return;
  }

  reply(ctx, {
    type: "transport-created",
    direction: message.direction,
    transportId: result.transportId,
    iceParameters: result.iceParameters,
    iceCandidates: result.iceCandidates,
    dtlsParameters: result.dtlsParameters,
  });
}

export async function onConnectTransport(
  ctx: SignalContext,
  message: ConnectTransportMessage,
): Promise<void> {
  const connected = await ctx.media.connectTransport(
    ctx.roomId,
    ctx.peerId,
    message.transportId,
    message.dtlsParameters,
  );

  if (!connected) {
    reply(ctx, { type: "error", code: "unknown-transport" });

    return;
  }

  reply(ctx, {
    type: "transport-connected",
    transportId: message.transportId,
  });
}
