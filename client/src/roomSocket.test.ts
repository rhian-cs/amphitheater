// @vitest-environment jsdom
import { PROTOCOL_VERSION, parseServerMessage } from "@amphi/shared/protocol";
import { describe, expect, it } from "vitest";
import { connectToRoom, type RoomSocketHandlers } from "./roomSocket";
import { FAKE_WEBSOCKET, FakeWebSocket } from "./testing/fakeWebSocket";

const ROOM_ID = "0123456789abcdef";

const NOOP_HANDLERS: RoomSocketHandlers = {
  onJoined: () => {},
  onPeerJoined: () => {},
  onPeerLeft: () => {},
  onPeerRenamed: () => {},
  onRejected: () => {},
  onClosed: () => {},
};

function lastSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1);

  if (!socket) throw new Error("no socket was created");

  return socket;
}

function connect(displayName = "quiet-falcon"): void {
  connectToRoom(ROOM_ID, displayName, NOOP_HANDLERS, FAKE_WEBSOCKET);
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

  it("translates frames into handler calls", () => {
    const calls: string[] = [];
    connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      {
        onJoined: (welcome, name) => calls.push(`joined:${welcome.you}:${name}`),
        onPeerJoined: (peer) => calls.push(`peer-joined:${peer.displayName}`),
        onPeerLeft: (peerId) => calls.push(`peer-left:${peerId}`),
        onPeerRenamed: (peerId, name) => calls.push(`renamed:${peerId}:${name}`),
        onRejected: (code) => calls.push(`rejected:${code}`),
        onClosed: () => calls.push("closed"),
      },
      FAKE_WEBSOCKET,
    );

    const socket = lastSocket();

    socket.receive({ type: "welcome", protocolVersion: PROTOCOL_VERSION, you: "aaaa", peers: [], producers: [] });
    socket.receive({ type: "peer-joined", peer: { id: "bbbb", displayName: "bold-lynx" } });
    socket.receive({ type: "peer-renamed", peerId: "bbbb", displayName: "swift-heron" });
    socket.receive({ type: "peer-left", peerId: "bbbb" });
    socket.receive({ type: "error", code: "room-full" });
    socket.receive({ type: "error", code: "rate-limited" });
    socket.close();

    expect(calls).toEqual([
      "joined:aaaa:quiet-falcon",
      "peer-joined:bold-lynx",
      "renamed:bbbb:swift-heron",
      "peer-left:bbbb",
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

describe("parseServerMessage", () => {
  it("parses each well-formed message type", () => {
    expect(
      parseServerMessage(
        JSON.stringify({
          type: "welcome",
          protocolVersion: 2,
          you: "aaaa",
          peers: [{ id: "bbbb", displayName: "bold-lynx" }],
          producers: [{ peerId: "bbbb", producerId: "p1", kind: "video" }],
        }),
      ),
    ).toEqual({
      type: "welcome",
      protocolVersion: 2,
      you: "aaaa",
      peers: [{ id: "bbbb", displayName: "bold-lynx" }],
      producers: [{ peerId: "bbbb", producerId: "p1", kind: "video" }],
    });

    expect(
      parseServerMessage(
        JSON.stringify({ type: "peer-joined", peer: { id: "x", displayName: "y" } }),
      ),
    ).toEqual({ type: "peer-joined", peer: { id: "x", displayName: "y" } });

    expect(
      parseServerMessage(JSON.stringify({ type: "peer-left", peerId: "x" })),
    ).toEqual({ type: "peer-left", peerId: "x" });

    expect(
      parseServerMessage(
        JSON.stringify({ type: "peer-renamed", peerId: "x", displayName: "y" }),
      ),
    ).toEqual({ type: "peer-renamed", peerId: "x", displayName: "y" });

    expect(
      parseServerMessage(JSON.stringify({ type: "error", code: "rate-limited" })),
    ).toEqual({ type: "error", code: "rate-limited" });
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
      '{"type":"error","code":"made-up"}',
      '{"type":"error"}',
      '{"type":"totally-new"}',
    ];

    for (const frame of badFrames) {
      expect(parseServerMessage(frame)).toBeNull();
    }
  });
});
