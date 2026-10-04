import {
  PROTOCOL_VERSION,
  parseServerMessage,
  type PeerId,
  type PeerView,
  type RoomErrorCode,
  type WelcomeMessage,
} from "@amphi/shared";

/** Events the room UI reacts to; the socket layer translates frames into these. */
export type RoomSocketHandlers = {
  onJoined: (welcome: WelcomeMessage) => void;
  onPeerJoined: (peer: PeerView) => void;
  onPeerLeft: (peerId: PeerId) => void;
  onRejected: (code: RoomErrorCode) => void;
  onClosed: () => void;
};

/** Everything the UI ever needs to do with the socket: hang up. */
export type RoomSocket = { close: () => void };

/** ws/wss mirrors the page's own origin (dev: Vite proxies ws too). */
function roomSocketUrl(roomId: string): string {
  const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";

  return `${scheme}//${window.location.host}/api/rooms/${roomId}/ws`;
}

/**
 * Opens a room socket and walks the join handshake. The SocketCtor
 * parameter exists so tests can drive the state machine with a double —
 * production always gets the global WebSocket.
 */
export function connectToRoom(
  roomId: string,
  handlers: RoomSocketHandlers,
  SocketCtor: typeof WebSocket = WebSocket,
): RoomSocket {
  const socket = new SocketCtor(roomSocketUrl(roomId));

  socket.onopen = () => {
    socket.send(
      JSON.stringify({ type: "join", protocolVersion: PROTOCOL_VERSION }),
    );
  };

  socket.onmessage = (event: MessageEvent) => {
    const message = parseServerMessage(String(event.data));

    // Unknown frames (a newer server's new message types) are ignored,
    // never fatal — this client just doesn't act on what it can't parse.
    if (!message) return;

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
      case "error":
        handlers.onRejected(message.code);
        return;
    }
  };

  socket.onclose = () => handlers.onClosed();

  return { close: () => socket.close() };
}
