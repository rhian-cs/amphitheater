import type {
  ProduceMessage,
  StopProduceMessage,
} from "@amphi/shared/protocol";
import { broadcastFrame } from "../wire.js";
import type { SignalContext } from "./context.js";
import { reply } from "./context.js";
import { announceTeardown } from "./teardown.js";

/** Share frames: a sharer starting and stopping outgoing tracks. */

export async function onProduce(
  ctx: SignalContext,
  message: ProduceMessage,
): Promise<void> {
  const result = await ctx.media.produce(
    ctx.roomId,
    ctx.peerId,
    message.transportId,
    message.kind,
    message.rtpParameters,
    message.targetFps,
  );

  if (!result.ok) {
    if (
      result.reason === "unknown-transport" ||
      result.reason === "wrong-direction"
    ) {
      reply(ctx, { type: "error", code: "unknown-transport" });
    } else if (result.reason === "kind-taken") {
      reply(ctx, { type: "error", code: "already-shared" });
    }

    return;
  }

  reply(ctx, {
    type: "produced",
    producerId: result.producerId,
    kind: message.kind,
  });
  broadcastFrame(
    ctx.rooms,
    ctx.roomId,
    {
      type: "new-producer",
      peerId: ctx.peerId,
      producerId: result.producerId,
      kind: message.kind,
      ...(message.targetFps !== undefined
        ? { targetFps: message.targetFps }
        : {}),
    },
    ctx.peerId,
  );

  ctx.log.info(
    { roomId: ctx.roomId, peerId: ctx.peerId, kind: message.kind },
    "share started",
  );
}

export async function onStopProduce(
  ctx: SignalContext,
  message: StopProduceMessage,
): Promise<void> {
  const teardown = ctx.media.stopProduce(
    ctx.roomId,
    ctx.peerId,
    message.producerId,
  );

  if (!teardown) return; // idempotent double-stop

  announceTeardown(ctx.rooms, ctx.roomId, teardown);

  ctx.log.info(
    { roomId: ctx.roomId, peerId: ctx.peerId, producerId: message.producerId },
    "share stopped",
  );
}
