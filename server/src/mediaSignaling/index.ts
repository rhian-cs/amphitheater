import type { ClientMessage } from "@amphi/shared/protocol";
import type { SignalContext } from "./context.js";
import { reply } from "./context.js";
import { onConnectTransport, onCreateTransport } from "./transport.js";
import { onProduce, onStopProduce } from "./share.js";
import { onConsume, onGetRouterCapabilities, onStopConsume } from "./watch.js";

/**
 * Media request handling for the room socket (task 4a). Connection
 * lifecycle (join, roster, rate limit, close) stays in
 * routes/roomWs.ts; this package only speaks media, one handler file
 * per concern: `transport.ts` (setup), `share.ts` (sharer),
 * `watch.ts` (viewer), `teardown.ts` (closures).
 *
 * Reply/ack frames carry no request id: clients keep one media
 * request outstanding at a time (protocol.ts documents the contract).
 * Media failures send an error frame and KEEP the connection — races
 * like "producer stopped while consuming" are normal life, unlike
 * malformed frames, which still close the socket.
 */

/** The post-join frames this package handles. */
export type MediaClientMessage = Extract<
  ClientMessage,
  | { type: "create-transport" }
  | { type: "connect-transport" }
  | { type: "produce" }
  | { type: "stop-produce" }
  | { type: "consume" }
  | { type: "stop-consume" }
  | { type: "get-router-capabilities" }
>;

/** The post-join frame types this package handles — an allow-list on
 * purpose. The old deny-list ("anything but join and rename") let a
 * new frame type fall into the media switch and vanish silently; chat
 * (task 13) was the first to arrive since. A type missing here is
 * refused at the gate in wsFrames, loudly. */
const MEDIA_CLIENT_MESSAGE_TYPES = new Set<ClientMessage["type"]>([
  "create-transport",
  "connect-transport",
  "produce",
  "stop-produce",
  "consume",
  "stop-consume",
  "get-router-capabilities",
] satisfies readonly MediaClientMessage["type"][]);

/** Narrowing guard for the roomWs dispatch. */
export function isMediaClientMessage(
  message: ClientMessage,
): message is MediaClientMessage {
  return MEDIA_CLIENT_MESSAGE_TYPES.has(message.type);
}

/** Entry point from roomWs; catches mediasoup rejections itself. */
export function handleMediaMessage(
  ctx: SignalContext,
  message: MediaClientMessage,
): void {
  void dispatchMediaMessage(ctx, message).catch((err) => {
    // mediasoup rejected the call (ortc validation etc.) — the
    // client gets a retryable error, not a dead connection.
    ctx.log.warn(
      { roomId: ctx.roomId, peerId: ctx.peerId, type: message.type, err },
      "media request failed",
    );
    reply(ctx, { type: "error", code: "media-failed" });
  });
}

async function dispatchMediaMessage(
  ctx: SignalContext,
  message: MediaClientMessage,
): Promise<void> {
  switch (message.type) {
    case "create-transport":
      return onCreateTransport(ctx, message);
    case "connect-transport":
      return onConnectTransport(ctx, message);
    case "produce":
      return onProduce(ctx, message);
    case "stop-produce":
      return onStopProduce(ctx, message);
    case "consume":
      return onConsume(ctx, message);
    case "stop-consume":
      return onStopConsume(ctx, message);
    case "get-router-capabilities":
      return onGetRouterCapabilities(ctx, message);
  }
}

export { announceTeardown } from "./teardown.js";
