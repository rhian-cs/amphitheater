import {
  PROTOCOL_VERSION,
  parseServerMessage,
  type PeerId,
  type PeerView,
  type RoomErrorCode,
  type WelcomeMessage,
} from "@amphi/shared/protocol";

/** Events the room UI reacts to; the socket layer translates frames into these. */
export type RoomSocketHandlers = {
  onJoined: (welcome: WelcomeMessage, displayName: string) => void;
  onPeerJoined: (peer: PeerView) => void;
  onPeerLeft: (peerId: PeerId) => void;
  onPeerRenamed: (peerId: PeerId, displayName: string) => void;
  onRejected: (code: RoomErrorCode) => void;
  onClosed: () => void;
};

/** Everything the UI ever needs to do with the socket: rename, hang up. */
export type RoomSocket = {
  rename: (displayName: string) => void;
  close: () => void;
};

/** ws/wss mirrors the page's own origin (dev: Vite proxies ws too). */
function roomSocketUrl(roomId: string): string {
  const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";

  return `${scheme}//${window.location.host}/api/rooms/${roomId}/ws`;
}

/**
 * Opens a room socket and walks the join handshake under the peer's
 * identity. The SocketCtor parameter exists so tests can drive the state
 * machine with a double — production always gets the global WebSocket.
 */
export function connectToRoom(
  roomId: string,
  displayName: string,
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
      }),
    );
  };

  socket.onmessage = (event: MessageEvent) => {
    const message = parseServerMessage(String(event.data));

    // Unknown frames (a newer server's new message types) are ignored,
    // never fatal — this client just doesn't act on what it can't parse.
    if (!message) return;

    switch (message.type) {
      case "welcome":
        handlers.onJoined(message, displayName);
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
      case "error":
        handlers.onRejected(message.code);
        return;
    }
  };

  socket.onclose = () => handlers.onClosed();

  return {
    // Mid-handshake or after a hang-up, renames have nowhere to go; the
    // UI's rename affordance only exists while joined, so this is belt
    // and braces.
    rename: (newName: string) => {
      if (socket.readyState !== SocketCtor.OPEN) return;

      socket.send(JSON.stringify({ type: "rename", displayName: newName }));
    },
    close: () => socket.close(),
  };
}
