import type {
  ConsumeMessage,
  GetRouterCapabilitiesMessage,
  StopConsumeMessage,
} from "@amphi/shared/protocol";
import type { SignalContext } from "./context.js";
import { reply } from "./context.js";

/** Watch frames: caps bootstrap and receiving others' producers. */

export async function onGetRouterCapabilities(
  ctx: SignalContext,
  _message: GetRouterCapabilitiesMessage,
): Promise<void> {
  const rtpCapabilities = await ctx.media.routerCapabilities();

  reply(ctx, { type: "router-capabilities", rtpCapabilities });
}

export async function onConsume(
  ctx: SignalContext,
  message: ConsumeMessage,
): Promise<void> {
  const result = await ctx.media.consume(
    ctx.roomId,
    ctx.peerId,
    message.transportId,
    message.producerId,
    message.rtpCapabilities,
  );

  if (!result.ok) {
    if (
      result.reason === "unknown-transport" ||
      result.reason === "wrong-direction"
    ) {
      reply(ctx, { type: "error", code: "unknown-transport" });
    } else if (result.reason === "unknown-producer") {
      reply(ctx, { type: "error", code: "unknown-producer" });
    } else if (result.reason === "not-consumable") {
      reply(ctx, { type: "error", code: "media-failed" });
    }

    return;
  }

  reply(ctx, {
    type: "consumed",
    consumerId: result.consumerId,
    producerId: message.producerId,
    kind: result.kind,
    rtpParameters: result.rtpParameters,
  });
}

export async function onStopConsume(
  ctx: SignalContext,
  message: StopConsumeMessage,
): Promise<void> {
  // Silent either way: closing a tile you already closed is fine.
  ctx.media.stopConsume(ctx.roomId, ctx.peerId, message.consumerId);
}
