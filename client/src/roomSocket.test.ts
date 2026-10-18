// @vitest-environment jsdom
import { PROTOCOL_VERSION, parseServerMessage } from "@amphi/shared/protocol";
import { describe, expect, it, vi } from "vitest";
import {
  connectToRoom,
  type RoomSocket,
  type RoomSocketHandlers,
} from "./roomSocket";
import { FAKE_WEBSOCKET, FakeWebSocket } from "./testing/fakeWebSocket";

const ROOM_ID = "0123456789abcdef";

const NOOP_HANDLERS: RoomSocketHandlers = {
  onJoined: () => {},
  onPeerJoined: () => {},
  onPeerLeft: () => {},
  onPeerRenamed: () => {},
  onProducerEvent: () => {},
  onRejected: () => {},
  onClosed: () => {},
};

function lastSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1);

  if (!socket) throw new Error("no socket was created");

  return socket;
}

function connect(displayName = "quiet-falcon"): void {
  connectToRoom(ROOM_ID, displayName, null, NOOP_HANDLERS, FAKE_WEBSOCKET);
}

describe("connectToRoom", () => {
  it("targets the room endpoint and sends join with version and name on open", () => {
    connect("amber-otter");

    const socket = lastSocket();

    expect(socket.url).toContain(`/api/rooms/${ROOM_ID}/ws`);

    socket.open();

    expect(socket.sent).toEqual([
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "amber-otter",
      }),
    ]);
  });

  it("sends the bearer token on the join when it has one (L3)", () => {
    connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      "tok-1",
      NOOP_HANDLERS,
      FAKE_WEBSOCKET,
    );

    lastSocket().open();

    expect(JSON.parse(lastSocket().sent[0]!)).toMatchObject({
      type: "join",
      token: "tok-1",
    });
  });

  it("translates frames into handler calls", () => {
    const calls: string[] = [];
    connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      null,
      {
        onJoined: (welcome) =>
          calls.push(`joined:${welcome.you.id}:${welcome.you.displayName}`),
        onPeerJoined: (peer) => calls.push(`peer-joined:${peer.displayName}`),
        onPeerLeft: (peerId) => calls.push(`peer-left:${peerId}`),
        onPeerRenamed: (peerId, name) =>
          calls.push(`renamed:${peerId}:${name}`),
        onProducerEvent: (event) => {
          if (event.type === "new") {
            calls.push(
              `new-producer:${event.producer.peerId}:${event.producer.kind}`,
            );
          } else if (event.type === "closed") {
            calls.push(`producer-closed:${event.producerId}`);
          } else {
            calls.push(`consumer-closed:${event.consumerId}`);
          }
        },
        onRejected: (code) => calls.push(`rejected:${code}`),
        onClosed: () => calls.push("closed"),
      },
      FAKE_WEBSOCKET,
    );

    const socket = lastSocket();

    socket.receive({
      type: "welcome",
      protocolVersion: PROTOCOL_VERSION,
      you: { id: "aaaa", displayName: "quiet-falcon", isVisitor: true, connected: true },
      peers: [],
      producers: [],
    });
    socket.receive({
      type: "peer-joined",
      peer: { id: "bbbb", displayName: "bold-lynx", isVisitor: true, connected: true },
    });
    socket.receive({
      type: "peer-renamed",
      peerId: "bbbb",
      displayName: "swift-heron",
    });
    socket.receive({ type: "peer-left", peerId: "bbbb" });
    socket.receive({
      type: "new-producer",
      peerId: "cccc",
      producerId: "p1",
      kind: "video",
    });
    socket.receive({ type: "producer-closed", producerId: "p1" });
    socket.receive({ type: "consumer-closed", consumerId: "c1" });
    socket.receive({ type: "error", code: "room-full" });
    socket.receive({ type: "error", code: "rate-limited" });
    socket.close();

    expect(calls).toEqual([
      "joined:aaaa:quiet-falcon",
      "peer-joined:bold-lynx",
      "renamed:bbbb:swift-heron",
      "peer-left:bbbb",
      "new-producer:cccc:video",
      "producer-closed:p1",
      "consumer-closed:c1",
      "rejected:room-full",
      "rejected:rate-limited",
      "closed",
    ]);
  });

  it("ignores malformed or unknown frames instead of crashing", () => {
    const calls: string[] = [];
    connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      null,
      {
        ...NOOP_HANDLERS,
        onJoined: () => calls.push("joined"),
        onRejected: () => calls.push("rejected"),
      },
      FAKE_WEBSOCKET,
    );

    const socket = lastSocket();

    socket.receiveRaw("not json at all");
    socket.receiveRaw("null");
    socket.receiveRaw(JSON.stringify({ type: "future-message" }));
    socket.receiveRaw(JSON.stringify({ type: "welcome", you: 42 }));
    socket.receiveRaw(
      JSON.stringify({ type: "peer-joined", peer: { id: "bbbb" } }),
    );
    socket.receiveRaw(
      JSON.stringify({ type: "peer-renamed", peerId: "bbbb", displayName: "" }),
    );
    socket.receiveRaw(JSON.stringify({ type: "error", code: "made-up" }));

    expect(calls).toEqual([]);
  });

  it("sends renames only while open", () => {
    const roomSocket = connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      null,
      NOOP_HANDLERS,
      FAKE_WEBSOCKET,
    );
    const socket = lastSocket();

    roomSocket.rename("bold-lynx"); // mid-handshake: nowhere to go
    expect(socket.sent).toEqual([]);

    socket.open();
    roomSocket.rename("bold-lynx");
    expect(socket.sent).toEqual([
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "quiet-falcon",
      }),
      JSON.stringify({ type: "rename", displayName: "bold-lynx" }),
    ]);

    roomSocket.close();
    roomSocket.rename("swift-heron"); // after hang-up: dropped
    expect(socket.sent).toHaveLength(2);
  });
});

describe("media requests over the room socket", () => {
  /** One macrotask: enough for the request queue to flush its head. */
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  function connectedSocket(handlers: Partial<RoomSocketHandlers> = {}): {
    roomSocket: RoomSocket;
    socket: FakeWebSocket;
  } {
    const roomSocket = connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      null,
      { ...NOOP_HANDLERS, ...handlers },
      FAKE_WEBSOCKET,
    );
    const socket = lastSocket();
    socket.open();

    return { roomSocket, socket };
  }

  it("round-trips a request through its matching reply; interleaved roster frames still land", async () => {
    const events: string[] = [];
    const { roomSocket, socket } = connectedSocket({
      onPeerJoined: () => events.push("peer-joined"),
    });

    const reply = roomSocket.mediaRequest({ type: "get-router-capabilities" });

    await flush(); // the queue sends in a microtask — let it out first

    socket.receive({
      type: "peer-joined",
      peer: { id: "bbbb", displayName: "bold-lynx", isVisitor: true, connected: true },
    });
    socket.receive({ type: "router-capabilities", rtpCapabilities: {} });

    await expect(reply).resolves.toEqual({
      type: "router-capabilities",
      rtpCapabilities: {},
    });
    expect(socket.sent[1]).toBe(
      JSON.stringify({ type: "get-router-capabilities" }),
    );
    expect(events).toEqual(["peer-joined"]);
  });

  it("a media error code answers the request and spares the connection", async () => {
    const rejected = vi.fn();
    const { roomSocket, socket } = connectedSocket({ onRejected: rejected });

    const reply = roomSocket.mediaRequest({
      type: "create-transport",
      direction: "send",
    });

    await flush();

    socket.receive({ type: "error", code: "already-shared" });

    await expect(reply).rejects.toBe("already-shared");
    expect(rejected).not.toHaveBeenCalled();

    // The connection lives on: the next request still round-trips.
    const retry = roomSocket.mediaRequest({ type: "get-router-capabilities" });

    await flush();

    socket.receive({ type: "router-capabilities", rtpCapabilities: {} });
    await expect(retry).resolves.toMatchObject({ type: "router-capabilities" });
  });

  it("a fatal error code both answers the request and rejects the connection", async () => {
    const rejected = vi.fn();
    const { roomSocket, socket } = connectedSocket({ onRejected: rejected });

    const reply = roomSocket.mediaRequest({
      type: "produce",
      transportId: "t1",
      kind: "video",
      rtpParameters: {},
    });

    await flush();

    socket.receive({ type: "error", code: "rate-limited" });

    await expect(reply).rejects.toBe("rate-limited");
    expect(rejected).toHaveBeenCalledWith("rate-limited");
  });

  it("ignores stray media error frames when nothing is pending", () => {
    const rejected = vi.fn();
    const { socket } = connectedSocket({ onRejected: rejected });

    socket.receive({ type: "error", code: "media-failed" });
    socket.receive({ type: "error", code: "unknown-producer" });

    expect(rejected).not.toHaveBeenCalled();
  });

  it("rejects the pending request when the socket dies", async () => {
    const { roomSocket, socket } = connectedSocket();

    const reply = roomSocket.mediaRequest({ type: "get-router-capabilities" });
    socket.close();

    await expect(reply).rejects.toBe("connection-lost");
  });

  it("serializes concurrent requests — one outstanding, in order", async () => {
    const { roomSocket, socket } = connectedSocket();

    // Sharing and watching are independent callers on one socket; the
    // queue — not UI discipline — upholds the protocol's contract.
    const first = roomSocket.mediaRequest({ type: "get-router-capabilities" });
    const second = roomSocket.mediaRequest({ type: "get-router-capabilities" });

    await flush();

    // Only the first has been sent; the second waits its turn.
    expect(socket.sent.slice(1)).toEqual([
      JSON.stringify({ type: "get-router-capabilities" }),
    ]);

    socket.receive({ type: "router-capabilities", rtpCapabilities: { n: 1 } });
    await expect(first).resolves.toMatchObject({ rtpCapabilities: { n: 1 } });

    // Now the second goes out and answers in its turn.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(socket.sent.slice(2)).toEqual([
      JSON.stringify({ type: "get-router-capabilities" }),
    ]);

    socket.receive({ type: "router-capabilities", rtpCapabilities: { n: 2 } });
    await expect(second).resolves.toMatchObject({ rtpCapabilities: { n: 2 } });
  });

  it("sends fire-and-forget frames while open and drops them after close", () => {
    const { roomSocket, socket } = connectedSocket();

    roomSocket.mediaSend({ type: "stop-produce", producerId: "p1" });
    expect(socket.sent[1]).toBe(
      JSON.stringify({ type: "stop-produce", producerId: "p1" }),
    );

    roomSocket.close();
    roomSocket.mediaSend({ type: "stop-produce", producerId: "p2" });
    expect(socket.sent).toHaveLength(2);
  });

  it("refuses media requests before the socket is open", async () => {
    const notOpen = connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      null,
      NOOP_HANDLERS,
      FAKE_WEBSOCKET,
    );

    await expect(
      notOpen.mediaRequest({ type: "get-router-capabilities" }),
    ).rejects.toBe("connection-lost");
  });
});

describe("parseServerMessage", () => {
  it("parses each well-formed message type", () => {
    expect(
      parseServerMessage(
        JSON.stringify({
          type: "welcome",
          protocolVersion: 2,
          you: { id: "aaaa", displayName: "quiet-falcon", isVisitor: true, connected: true },
          peers: [{ id: "bbbb", displayName: "bold-lynx", isVisitor: true, connected: true }],
          producers: [{ peerId: "bbbb", producerId: "p1", kind: "video" }],
        }),
      ),
    ).toEqual({
      type: "welcome",
      protocolVersion: 2,
      you: { id: "aaaa", displayName: "quiet-falcon", isVisitor: true, connected: true },
      peers: [{ id: "bbbb", displayName: "bold-lynx", isVisitor: true, connected: true }],
      producers: [{ peerId: "bbbb", producerId: "p1", kind: "video" }],
    });

    expect(
      parseServerMessage(
        JSON.stringify({
          type: "peer-joined",
          peer: { id: "x", displayName: "y", isVisitor: true, connected: true },
        }),
      ),
    ).toEqual({
      type: "peer-joined",
      peer: { id: "x", displayName: "y", isVisitor: true, connected: true },
    });

    expect(
      parseServerMessage(JSON.stringify({ type: "peer-left", peerId: "x" })),
    ).toEqual({ type: "peer-left", peerId: "x" });

    expect(
      parseServerMessage(
        JSON.stringify({ type: "peer-renamed", peerId: "x", displayName: "y" }),
      ),
    ).toEqual({ type: "peer-renamed", peerId: "x", displayName: "y" });

    // v5: grace-window presence flips — a roster entry that is NOT gone.
    expect(
      parseServerMessage(
        JSON.stringify({ type: "peer-disconnected", peerId: "x" }),
      ),
    ).toEqual({ type: "peer-disconnected", peerId: "x" });

    expect(
      parseServerMessage(
        JSON.stringify({ type: "peer-reconnected", peerId: "x" }),
      ),
    ).toEqual({ type: "peer-reconnected", peerId: "x" });

    // v5: the server's heartbeat answer.
    expect(parseServerMessage(JSON.stringify({ type: "pong" }))).toEqual({
      type: "pong",
    });

    expect(
      parseServerMessage(
        JSON.stringify({ type: "error", code: "rate-limited" }),
      ),
    ).toEqual({ type: "error", code: "rate-limited" });
  });

  it("parses a v5 welcome carrying a resume token", () => {
    const raw = JSON.stringify({
      type: "welcome",
      protocolVersion: 5,
      you: { id: "aaaa", displayName: "quiet-falcon", isVisitor: true, connected: true },
      peers: [],
      producers: [],
      resumeToken: "opaque-1",
    });

    expect(parseServerMessage(raw)).toEqual({
      type: "welcome",
      protocolVersion: 5,
      you: { id: "aaaa", displayName: "quiet-falcon", isVisitor: true, connected: true },
      peers: [],
      producers: [],
      resumeToken: "opaque-1",
    });

    // Absent token is still a good welcome: it means resuming is
    // unavailable, not that the frame is garbage.
    const bare = JSON.stringify({
      type: "welcome",
      protocolVersion: 5,
      you: { id: "aaaa", displayName: "quiet-falcon", isVisitor: true, connected: true },
      peers: [],
      producers: [],
    });

    expect(parseServerMessage(bare)).not.toBeNull();
    expect(parseServerMessage(bare)).not.toHaveProperty("resumeToken");
  });

  it("rejects malformed variants of every type", () => {
    const badFrames = [
      "",
      "[]",
      // v2 welcome: missing the v3 producers snapshot.
      '{"type":"welcome","protocolVersion":3,"you":"a","peers":[]}',
      // producer view with a bogus kind.
      '{"type":"welcome","protocolVersion":3,"you":"a","peers":[],"producers":[{"peerId":"b","producerId":"p1","kind":"smell"}]}',
      '{"type":"peer-joined","peer":{"displayName":"x"}}',
      '{"type":"peer-joined","peer":{"id":7,"displayName":"x"}}',
      '{"type":"peer-left","peerId":7}',
      '{"type":"peer-renamed","peerId":7,"displayName":"x"}',
      '{"type":"peer-renamed","peerId":"x","displayName":" padded "}',
      // v5 strictness: a v4 PeerView (no `connected`) no longer parses —
      // that is exactly what the version bump buys.
      '{"type":"peer-joined","peer":{"id":"x","displayName":"y","isVisitor":true}}',
      '{"type":"peer-joined","peer":{"id":"x","displayName":"y","isVisitor":true,"connected":"yes"}}',
      '{"type":"peer-disconnected","peerId":7}',
      '{"type":"peer-reconnected"}',
      // resumeToken present but not a string = malformed welcome.
      '{"type":"welcome","protocolVersion":5,"you":{"id":"a","displayName":"y","isVisitor":true,"connected":true},"peers":[],"producers":[],"resumeToken":7}',
      '{"type":"error","code":"made-up"}',
      '{"type":"error"}',
      '{"type":"totally-new"}',
    ];

    for (const frame of badFrames) {
      expect(parseServerMessage(frame)).toBeNull();
    }
  });
});
