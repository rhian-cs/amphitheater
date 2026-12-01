import type { FastifyBaseLogger } from "fastify";
import {
  parseClientMessage,
  RATE_LIMIT_MAX_MESSAGES,
  RATE_LIMIT_WINDOW_MS,
  type ChatMessage,
  type RenameMessage,
} from "@amphi/shared/protocol";
import type { WebSocket } from "ws";
import { handleMediaMessage, isMediaClientMessage } from "../mediaSignaling/index.js";
import type { Media } from "../media/index.js";
import type { RoomRegistry } from "../rooms.js";
import { broadcastFrame, rejectConnection, sendFrame } from "../wire.js";
import type { Session } from "./wsJoin.js";

/**
 * One post-join inbound frame (split out of roomWs): parse, rate-check,
 * then dispatch — `ping` answered here, `chat` relayed to the room
 * (task 13), media frames to the media handlers, `rename` to the
 * identity rules. The sliding-window limiter lives here too: it exists
 * precisely for floods of valid frames, `rename` being the first
 * message a peer can send more than once.
 */

/** Sliding-window limiter, scoped to one connection — it dies with the
 * socket, so there is nothing to clean up. `takes()` both checks and
 * records: a call is the attempt. */
export function createSlidingWindowLimiter(
  opts: { max?: number; windowMs?: number; now?: () => number } = {},
): { takes: () => boolean } {
  const max = opts.max ?? RATE_LIMIT_MAX_MESSAGES;
  const windowMs = opts.windowMs ?? RATE_LIMIT_WINDOW_MS;
  const now = opts.now ?? Date.now;
  const sendTimes: number[] = [];

  return {
    takes(): boolean {
      const time = now();

      while (sendTimes[0] !== undefined && time - sendTimes[0] >= windowMs) {
        sendTimes.shift();
      }

      if (sendTimes.length >= max) return false;

      sendTimes.push(time);

      return true;
    },
  };
}

export type FrameDeps = {
  socket: WebSocket;
  rooms: RoomRegistry;
  media: Media;
  roomId: string;
  session: Session;
  limiter: { takes: () => boolean };
  /** The connection's clock (task 13): stamps `chat-sent.sentAt` so
   * one clock orders the room; tests freeze it. */
  now: () => number;
  log: FastifyBaseLogger;
  data: Buffer;
};

/** Parse, rate-check, dispatch — in that order. */
export function handleFrame(deps: FrameDeps): void {
  const message = parseClientMessage(deps.data.toString());

  // Garbage self-terminates on the first frame (the limiter exists
  // for floods of *valid* messages), and a post-join "join" is
  // protocol misuse: same treatment. `ping` (task 11) and `chat`
  // (task 13) are the other non-media frames a joined peer may send.
  if (
    !message ||
    (message.type !== "rename" &&
      message.type !== "ping" &&
      message.type !== "chat" &&
      !isMediaClientMessage(message))
  ) {
    rejectConnection(deps.socket, "invalid-message");

    return;
  }

  if (!deps.limiter.takes()) {
    deps.log.info(
      { roomId: deps.roomId, peerId: deps.session.peerId },
      "ws closed: rate limited",
    );
    rejectConnection(deps.socket, "rate-limited");

    return;
  }

  // Heartbeat answer (task 11): the client pings because browsers
  // cannot send ws protocol-level pings; the reply proves — on an
  // otherwise idle link — that the server is still there. Counted by
  // the limiter above like every frame: one ping per PING_INTERVAL_MS
  // spends a fiftieth of the window's budget.
  if (message.type === "ping") {
    sendFrame(deps.socket, { type: "pong" });

    return;
  }

  if (message.type === "chat") {
    relayChat(deps, message);

    return;
  }

  if (isMediaClientMessage(message)) {
    handleMediaMessage(
      {
        socket: deps.socket,
        rooms: deps.rooms,
        media: deps.media,
        roomId: deps.roomId,
        peerId: deps.session.peerId,
        log: deps.log,
      },
      message,
    );

    return;
  }

  applyRename(deps, message);
}

/**
 * Audit L3: the server-stamped name is the account's identity in the
 * room — a rename from an account join is protocol misuse (the UI
 * never offers it), and a spoofing client must not get a silent
 * no-op either. Loud refusal, connection closed.
 */
function applyRename(deps: FrameDeps, message: RenameMessage): void {
  if (!deps.session.isVisitor) {
    deps.log.info(
      { roomId: deps.roomId, peerId: deps.session.peerId },
      "ws closed: rename refused (account join)",
    );
    rejectConnection(deps.socket, "invalid-state");

    return;
  }

  deps.rooms.renamePeer(deps.roomId, deps.session.peerId, message.displayName);

  // Echoed to the renamer too: the server is the source of truth, so
  // the UI updates on confirmation rather than optimistic local state.
  broadcastFrame(deps.rooms, deps.roomId, {
    type: "peer-renamed",
    peerId: deps.session.peerId,
    displayName: message.displayName,
  });

  deps.log.info(
    { roomId: deps.roomId, peerId: deps.session.peerId, displayName: message.displayName },
    "peer renamed",
  );
}

/**
 * Task 13: relay one chat message to the whole room, author included
 * — the echo is the author's ack (no optimistic send). The server is
 * the source of truth for who spoke: name and visitor flag are the
 * registry's at relay time (a snapshot — a later rename never
 * rewrites history) and the timestamp is the connection's clock, so
 * one clock orders the room. In-grace peers have a null socket and
 * miss the message: chat is ephemeral by spec, no replay. The log
 * carries metadata only — never the text.
 */
function relayChat(deps: FrameDeps, message: ChatMessage): void {
  const peer = deps.rooms.getPeer(deps.roomId, deps.session.peerId);

  // Reachable in one race: a leave receipt (ROOM4b) removes the seat
  // while the dying page's socket is still open. A seat that is gone
  // has no name to sign with, so the frame is refused — never a silent
  // no-op, never a crash.
  if (!peer) {
    deps.log.info(
      { roomId: deps.roomId, peerId: deps.session.peerId },
      "ws closed: chat from a gone peer",
    );
    rejectConnection(deps.socket, "invalid-state");

    return;
  }

  broadcastFrame(deps.rooms, deps.roomId, {
    type: "chat-sent",
    peerId: peer.id,
    displayName: peer.displayName,
    isVisitor: peer.isVisitor,
    text: message.text,
    sentAt: deps.now(),
  });

  deps.log.debug(
    {
      roomId: deps.roomId,
      peerId: peer.id,
      bytes: Buffer.byteLength(message.text, "utf8"),
    },
    "chat relayed",
  );
}
