import type {
  ClientMessage,
  MediaErrorCode,
  PeerId,
  PeerView,
  ProducerView,
  RoomErrorCode,
  ServerMessage,
  WelcomeMessage,
} from "@amphi/shared/protocol";
import { wsUrlFor } from "./instance";
import {
  PROTOCOL_VERSION,
  isMediaErrorCode,
  parseServerMessage,
} from "@amphi/shared/protocol";

/**
 * Watch-side producer lifecycle, translated from server frames: a
 * share appearing, and the two flavors of it going away. Keep as one
 * event so consumers switch on it exactly once.
 */
export type ProducerEvent =
  | { type: "new"; producer: ProducerView }
  | { type: "closed"; producerId: string }
  | { type: "consumer-closed"; consumerId: string };

/** Events the room UI reacts to; the socket layer translates frames into these. */
export type RoomSocketHandlers = {
  /** `welcome` arrived: the join is complete. `welcome.you` is the
   * SERVER's view of this peer (audit L3) — stamped name included —
   * so that's what the UI shows, never the name it sent. */
  onJoined: (welcome: WelcomeMessage) => void;
  onPeerJoined: (peer: PeerView) => void;
  onPeerLeft: (peerId: PeerId) => void;
  onPeerRenamed: (peerId: PeerId, displayName: string) => void;
  onProducerEvent: (event: ProducerEvent) => void;
  /** Fatal error frames only — the media codes are request-scoped and never reach this. */
  onRejected: (code: Exclude<RoomErrorCode, MediaErrorCode>) => void;
  onClosed: () => void;
};

/** The media frames this client sends; mirror of the server's guard. */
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

/** The request/reply subset: replies carry no request id, so these are the ones a caller can await. */
export type MediaRequestMessage = Extract<
  MediaClientMessage,
  | { type: "create-transport" }
  | { type: "connect-transport" }
  | { type: "produce" }
  | { type: "consume" }
  | { type: "get-router-capabilities" }
>;

/** Why a media request failed: the server's error code, or the socket dying. */
export type MediaRequestReject = RoomErrorCode | "connection-lost";

/** Everything the UI ever needs to do with the socket: rename, hang up, media. */
export type RoomSocket = {
  rename: (displayName: string) => void;
  /** Sends a media request and resolves with its reply frame (rejects: MediaRequestReject). */
  mediaRequest: (message: MediaRequestMessage) => Promise<ServerMessage>;
  /** Fire-and-forget media frames (stop-produce/stop-consume have no reply). */
  mediaSend: (message: MediaClientMessage) => void;
  close: () => void;
};

/** Which reply frame answers which request — the protocol's one-outstanding contract. */
const MEDIA_REPLY_TYPE: Record<
  MediaRequestMessage["type"],
  ServerMessage["type"]
> = {
  "create-transport": "transport-created",
  "connect-transport": "transport-connected",
  produce: "produced",
  consume: "consumed",
  "get-router-capabilities": "router-capabilities",
};

/**
 * The room ws URL: same-origin in browsers (ws/wss mirrors the page,
 * and dev's Vite proxies ws too), the chosen instance in the desktop
 * shell — instance.ts owns the rule.
 */
function roomSocketUrl(roomId: string): string {
  return wsUrlFor(`/api/rooms/${roomId}/ws`);
}

/**
 * Opens a room socket and walks the join handshake under the peer's
 * identity. A non-null token (audit L3) asks the server to join as
 * the account — the server stamps the name; `displayName` stands only
 * for visitors and token-less joins. The SocketCtor parameter exists
 * so tests can drive the state machine with a double — production
 * always gets the global WebSocket.
 *
 * Media frames share the socket (protocol v3): requests are awaited via
 * mediaRequest, and the four media error codes are request-scoped —
 * they reject the pending request without touching the connection,
 * which is exactly how the server means them.
 */
export function connectToRoom(
  roomId: string,
  displayName: string,
  token: string | null,
  handlers: RoomSocketHandlers,
  SocketCtor: typeof WebSocket = WebSocket,
): RoomSocket {
  const socket = new SocketCtor(roomSocketUrl(roomId));

  socket.onopen = () => {
    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName,
        ...(token !== null ? { token } : {}),
      }),
    );
  };

  // At most one outstanding media request — the protocol promises the
  // next frame of the matching type answers it (no request ids).
  let pending: {
    expected: ServerMessage["type"];
    resolve: (message: ServerMessage) => void;
    reject: (reason: MediaRequestReject) => void;
  } | null = null;

  // Tail of the media request queue — send-and-await one at a time.
  let queueTail: Promise<void> = Promise.resolve();

  function failPending(reason: MediaRequestReject): void {
    if (!pending) return;

    const reject = pending.reject;
    pending = null;
    reject(reason);
  }

  socket.onmessage = (event: MessageEvent) => {
    const message = parseServerMessage(String(event.data));

    // Unknown frames (a newer server's new message types) are ignored,
    // never fatal — this client just doesn't act on what it can't parse.
    if (!message) return;

    if (message.type === "error") {
      if (pending) {
        failPending(message.code);
      }

      // Media codes answer requests and are never fatal; everything
      // else is the server hanging up (a close follows) — surface it.
      if (!isMediaErrorCode(message.code)) {
        handlers.onRejected(message.code);
      }

      return;
    }

    if (pending && message.type === pending.expected) {
      const resolve = pending.resolve;
      pending = null;
      resolve(message);

      return;
    }

    switch (message.type) {
      case "welcome":
        handlers.onJoined(message);
        return;
      case "peer-joined":
        handlers.onPeerJoined(message.peer);
        return;
      case "peer-left":
        handlers.onPeerLeft(message.peerId);
        return;
      case "peer-renamed":
        handlers.onPeerRenamed(message.peerId, message.displayName);
        return;
      case "new-producer":
        handlers.onProducerEvent({
          type: "new",
          producer: {
            peerId: message.peerId,
            producerId: message.producerId,
            kind: message.kind,
          },
        });
        return;
      case "producer-closed":
        handlers.onProducerEvent({
          type: "closed",
          producerId: message.producerId,
        });
        return;
      case "consumer-closed":
        handlers.onProducerEvent({
          type: "consumer-closed",
          consumerId: message.consumerId,
        });
        return;
      default:
        // Nothing else arrives unsolicited — media replies are matched
        // to pending requests above.
        return;
    }
  };

  socket.onclose = () => {
    failPending("connection-lost");
    handlers.onClosed();
  };

  function send(message: ClientMessage): void {
    if (socket.readyState !== SocketCtor.OPEN) return;

    socket.send(JSON.stringify(message));
  }

  return {
    // Mid-handshake or after a hang-up, renames have nowhere to go; the
    // UI's rename affordance only exists while joined, so this is belt
    // and braces.
    rename: (newName: string) => {
      send({ type: "rename", displayName: newName });
    },

    mediaRequest: (message) => {
      // FIFO queue: the protocol allows ONE outstanding media request
      // per connection (replies carry no request id), and sharing and
      // watching are independent callers on the same socket — the
      // queue is the contract's enforcement point, not UI discipline.
      const run = () =>
        new Promise<ServerMessage>((resolve, reject) => {
          if (socket.readyState !== SocketCtor.OPEN) {
            reject("connection-lost");

            return;
          }

          if (pending) {
            // Contract violation (one outstanding request) — a bug loud
            // enough to break the UI flow, so it surfaces as a thrown
            // Error, not a share-state code.
            reject(new Error("media request already in flight"));

            return;
          }

          pending = {
            expected: MEDIA_REPLY_TYPE[message.type],
            resolve,
            reject,
          };

          socket.send(JSON.stringify(message));
        });

      const result = queueTail.then(run, run);
      queueTail = result.then(
        () => {},
        () => {},
      );

      return result;
    },

    mediaSend: (message) => {
      send(message);
    },

    close: () => socket.close(),
  };
}
