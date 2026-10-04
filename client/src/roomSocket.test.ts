// @vitest-environment jsdom
import { PROTOCOL_VERSION, parseServerMessage } from "@amphi/shared";
import { describe, expect, it } from "vitest";
import { connectToRoom } from "./roomSocket";
import { FAKE_WEBSOCKET, FakeWebSocket } from "./testing/fakeWebSocket";

const ROOM_ID = "0123456789abcdef";

function lastSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1);

  if (!socket) throw new Error("no socket was created");

  return socket;
}

describe("connectToRoom", () => {
  it("targets the room endpoint and sends join with the protocol version on open", () => {
    connectToRoom(ROOM_ID, {
      onJoined: () => {},
      onPeerJoined: () => {},
      onPeerLeft: () => {},
      onRejected: () => {},
      onClosed: () => {},
    }, FAKE_WEBSOCKET);

    const socket = lastSocket();

    expect(socket.url).toContain(`/api/rooms/${ROOM_ID}/ws`);

    socket.open();

    expect(socket.sent).toEqual([
      JSON.stringify({ type: "join", protocolVersion: PROTOCOL_VERSION }),
    ]);
  });

  it("translates frames into handler calls", () => {
    const calls: string[] = [];
    connectToRoom(ROOM_ID, {
      onJoined: (welcome) => calls.push(`joined:${welcome.you}`),
      onPeerJoined: (peer) => calls.push(`peer-joined:${peer.id}`),
      onPeerLeft: (peerId) => calls.push(`peer-left:${peerId}`),
      onRejected: (code) => calls.push(`rejected:${code}`),
      onClosed: () => calls.push("closed"),
    }, FAKE_WEBSOCKET);

    const socket = lastSocket();

    socket.receive({ type: "welcome", protocolVersion: PROTOCOL_VERSION, you: "aaaa", peers: [] });
    socket.receive({ type: "peer-joined", peer: { id: "bbbb" } });
    socket.receive({ type: "peer-left", peerId: "bbbb" });
    socket.receive({ type: "error", code: "room-full" });
    socket.close();

    expect(calls).toEqual([
      "joined:aaaa",
      "peer-joined:bbbb",
      "peer-left:bbbb",
      "rejected:room-full",
      "closed",
    ]);
  });

  it("ignores malformed or unknown frames instead of crashing", () => {
    const calls: string[] = [];
    connectToRoom(ROOM_ID, {
      onJoined: () => calls.push("joined"),
      onPeerJoined: () => calls.push("peer-joined"),
      onPeerLeft: () => calls.push("peer-left"),
      onRejected: () => calls.push("rejected"),
      onClosed: () => calls.push("closed"),
    }, FAKE_WEBSOCKET);

    const socket = lastSocket();

    socket.receiveRaw("not json at all");
    socket.receiveRaw("null");
    socket.receiveRaw(JSON.stringify({ type: "future-message" }));
    socket.receiveRaw(JSON.stringify({ type: "welcome", you: 42 }));

    expect(calls).toEqual([]);
  });
});

describe("parseServerMessage", () => {
  it("parses each well-formed message type", () => {
    expect(
      parseServerMessage(
        JSON.stringify({
          type: "welcome",
          protocolVersion: 1,
          you: "aaaa",
          peers: [{ id: "bbbb" }],
        }),
      ),
    ).toEqual({
      type: "welcome",
      protocolVersion: 1,
      you: "aaaa",
      peers: [{ id: "bbbb" }],
    });

    expect(parseServerMessage(JSON.stringify({ type: "peer-joined", peer: { id: "x" } }))).toEqual({
      type: "peer-joined",
      peer: { id: "x" },
    });

    expect(parseServerMessage(JSON.stringify({ type: "peer-left", peerId: "x" }))).toEqual({
      type: "peer-left",
      peerId: "x",
    });

    expect(parseServerMessage(JSON.stringify({ type: "error", code: "room-full" }))).toEqual({
      type: "error",
      code: "room-full",
    });
  });

  it("rejects malformed variants of every type", () => {
    const badFrames = [
      "",
      "[]",
      '{"type":"welcome","protocolVersion":1,"you":"a","peers":[{"id":1}]}',
      '{"type":"welcome","protocolVersion":"1","you":"a","peers":[]}',
      '{"type":"welcome","protocolVersion":1,"peers":[]}',
      '{"type":"peer-joined","peer":{"id":7}}',
      '{"type":"peer-left","peerId":7}',
      '{"type":"error","code":"made-up"}',
      '{"type":"error"}',
      '{"type":"totally-new"}',
    ];

    for (const frame of badFrames) {
      expect(parseServerMessage(frame)).toBeNull();
    }
  });
});
