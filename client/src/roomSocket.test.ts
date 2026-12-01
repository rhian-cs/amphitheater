// @vitest-environment jsdom
import type { ChatSentMessage, WelcomeMessage } from "@amphi/shared/protocol";
import {
  MAX_CHAT_LENGTH,
  PROTOCOL_VERSION,
  parseServerMessage,
} from "@amphi/shared/protocol";
import { describe, expect, it, vi } from "vitest";
import {
  connectToRoom,
  openRoomSession,
  type RoomSocket,
  type RoomSocketHandlers,
} from "./roomSocket";
import { FAKE_WEBSOCKET, FakeWebSocket } from "./testing/fakeWebSocket";

const ROOM_ID = "0123456789abcdef";

const NOOP_HANDLERS: RoomSocketHandlers = {
  onJoined: () => {},
  onPeerJoined: () => {},
  onPeerLeft: () => {},
  onPeerDisconnected: () => {},
  onPeerReconnected: () => {},
  onPeerRenamed: () => {},
  onChat: () => {},
  onProducerEvent: () => {},
  onRejected: () => {},
  onClosed: () => {},
};

/** A relayed chat message as the server stamps it (task 13). */
const CHAT_SENT: ChatSentMessage = {
  type: "chat-sent",
  peerId: "bbbb",
  displayName: "bold-lynx",
  isVisitor: true,
  text: "hello",
  sentAt: 1_000,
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
        onJoined: (welcome) =>
          calls.push(`joined:${welcome.you.id}:${welcome.you.displayName}`),
        onPeerJoined: (peer) => calls.push(`peer-joined:${peer.displayName}`),
        onPeerLeft: (peerId) => calls.push(`peer-left:${peerId}`),
        onPeerDisconnected: (peerId) =>
          calls.push(`peer-disconnected:${peerId}`),
        onPeerReconnected: (peerId) => calls.push(`peer-reconnected:${peerId}`),
        onPeerRenamed: (peerId, name) =>
          calls.push(`renamed:${peerId}:${name}`),
        onChat: (message) =>
          calls.push(`chat:${message.peerId}:${message.displayName}:${message.text}`),
        onProducerEvent: (event) => {
          if (event.type === "new") {
            calls.push(
              `new-producer:${event.producer.peerId}:${event.producer.shareId}:${event.producer.kind}:${event.producer.targetFps ?? "-"}`,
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
      you: {
        id: "aaaa",
        displayName: "quiet-falcon",
        isVisitor: true,
        connected: true,
      },
      peers: [],
      producers: [],
    });
    socket.receive({
      type: "peer-joined",
      peer: {
        id: "bbbb",
        displayName: "bold-lynx",
        isVisitor: true,
        connected: true,
      },
    });
    socket.receive({
      type: "peer-renamed",
      peerId: "bbbb",
      displayName: "swift-heron",
    });
    socket.receive({ type: "peer-left", peerId: "bbbb" });
    socket.receive({ type: "peer-disconnected", peerId: "bbbb" });
    socket.receive({ type: "peer-reconnected", peerId: "bbbb" });
    socket.receive({
      type: "chat-sent",
      peerId: "bbbb",
      displayName: "bold-lynx",
      isVisitor: true,
      text: "hello room",
      sentAt: 1_000,
    });
    socket.receive({ type: "pong" });
    socket.receive({
      type: "new-producer",
      peerId: "cccc",
      shareId: "s1",
      producerId: "p1",
      kind: "video",
      targetFps: 60,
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
      "peer-disconnected:bbbb",
      "peer-reconnected:bbbb",
      "chat:bbbb:bold-lynx:hello room",
      "new-producer:cccc:s1:video:60",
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

describe("chat over the room socket (task 13)", () => {
  it("sends chat only while open", () => {
    const roomSocket = connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      NOOP_HANDLERS,
      FAKE_WEBSOCKET,
    );
    const socket = lastSocket();

    roomSocket.chat("too early"); // mid-handshake: nowhere to go
    expect(socket.sent).toEqual([]);

    socket.open();
    roomSocket.chat("hello room");
    expect(socket.sent).toEqual([
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "quiet-falcon",
      }),
      JSON.stringify({ type: "chat", text: "hello room" }),
    ]);

    roomSocket.close();
    roomSocket.chat("too late"); // after hang-up: dropped
    expect(socket.sent).toHaveLength(2);
  });

  it("normalizes a draft before the wire — a pasted tab never becomes a fatal frame", () => {
    const roomSocket = connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      NOOP_HANDLERS,
      FAKE_WEBSOCKET,
    );
    const socket = lastSocket();
    socket.open();

    roomSocket.chat("a\tb");
    roomSocket.chat("  padded  ");
    roomSocket.chat("win\r\nlines\rand a lone\r");
    roomSocket.chat("nul\u0000 and bell\u0007 and esc\u001b");
    roomSocket.chat("line\nbreak kept");

    expect(socket.sent.slice(1)).toEqual(
      [
        "a b",
        "padded",
        "win\nlines\nand a lone",
        "nul and bell and esc",
        "line\nbreak kept",
      ].map((text) => JSON.stringify({ type: "chat", text })),
    );
  });

  it("drops what normalizes to blank, or over the cap, locally — never a refused frame", () => {
    const roomSocket = connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      NOOP_HANDLERS,
      FAKE_WEBSOCKET,
    );
    const socket = lastSocket();
    socket.open();

    roomSocket.chat("   ");
    roomSocket.chat("\t\t");
    roomSocket.chat("\n");
    roomSocket.chat("\u0000");
    roomSocket.chat(`${"a".repeat(MAX_CHAT_LENGTH)}x`);

    expect(socket.sent).toHaveLength(1); // the join alone
  });

  it("a chat-sent frame reaches onChat with the server's stamps; a malformed one is ignored", () => {
    const seen: ChatSentMessage[] = [];
    connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      { ...NOOP_HANDLERS, onChat: (message) => seen.push(message) },
      FAKE_WEBSOCKET,
    );
    const socket = lastSocket();

    socket.receive(CHAT_SENT);
    socket.receiveRaw(JSON.stringify({ ...CHAT_SENT, sentAt: "yesterday" }));
    socket.receiveRaw(
      JSON.stringify({ ...CHAT_SENT, displayName: " padded " }),
    );
    socket.receive({ ...CHAT_SENT, peerId: "aaaa", text: "second" });

    expect(seen).toEqual([CHAT_SENT, { ...CHAT_SENT, peerId: "aaaa", text: "second" }]);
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
      peer: {
        id: "bbbb",
        displayName: "bold-lynx",
        isVisitor: true,
        connected: true,
      },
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
      shareId: "s1",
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
          you: {
            id: "aaaa",
            displayName: "quiet-falcon",
            isVisitor: true,
            connected: true,
          },
          peers: [
            {
              id: "bbbb",
              displayName: "bold-lynx",
              isVisitor: true,
              connected: true,
            },
          ],
          producers: [
            { peerId: "bbbb", shareId: "s1", producerId: "p1", kind: "video" },
          ],
        }),
      ),
    ).toEqual({
      type: "welcome",
      protocolVersion: 2,
      you: {
        id: "aaaa",
        displayName: "quiet-falcon",
        isVisitor: true,
        connected: true,
      },
      peers: [
        {
          id: "bbbb",
          displayName: "bold-lynx",
          isVisitor: true,
          connected: true,
        },
      ],
      producers: [
        { peerId: "bbbb", shareId: "s1", producerId: "p1", kind: "video" },
      ],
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
      you: {
        id: "aaaa",
        displayName: "quiet-falcon",
        isVisitor: true,
        connected: true,
      },
      peers: [],
      producers: [],
      resumeToken: "opaque-1",
    });

    expect(parseServerMessage(raw)).toEqual({
      type: "welcome",
      protocolVersion: 5,
      you: {
        id: "aaaa",
        displayName: "quiet-falcon",
        isVisitor: true,
        connected: true,
      },
      peers: [],
      producers: [],
      resumeToken: "opaque-1",
    });

    // Absent token is still a good welcome: it means resuming is
    // unavailable, not that the frame is garbage.
    const bare = JSON.stringify({
      type: "welcome",
      protocolVersion: 5,
      you: {
        id: "aaaa",
        displayName: "quiet-falcon",
        isVisitor: true,
        connected: true,
      },
      peers: [],
      producers: [],
    });

    expect(parseServerMessage(bare)).not.toBeNull();
    expect(parseServerMessage(bare)).not.toHaveProperty("resumeToken");
  });

  it("parses a new-producer carrying an fps target", () => {
    const raw = JSON.stringify({
      type: "new-producer",
      producerId: "p1",
      peerId: "bbbb",
      shareId: "s1",
      kind: "video",
      targetFps: 60,
    });

    expect(parseServerMessage(raw)).toEqual({
      type: "new-producer",
      producerId: "p1",
      peerId: "bbbb",
      shareId: "s1",
      kind: "video",
      targetFps: 60,
    });

    // Absent target is still a good frame: nothing declares it.
    const bare = JSON.stringify({
      type: "new-producer",
      producerId: "p1",
      peerId: "bbbb",
      shareId: "s1",
      kind: "video",
    });

    expect(parseServerMessage(bare)).not.toBeNull();
    expect(parseServerMessage(bare)).not.toHaveProperty("targetFps");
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
      // fps target present but not a positive number = malformed frame.
      '{"type":"new-producer","producerId":"p1","peerId":"b","kind":"video","targetFps":"sixty"}',
      '{"type":"new-producer","producerId":"p1","peerId":"b","kind":"video","targetFps":0}',
      // v7 strictness: a producer view without a share id no longer
      // parses — and neither does an off-pattern id.
      '{"type":"new-producer","producerId":"p1","peerId":"b","kind":"video"}',
      '{"type":"new-producer","producerId":"p1","peerId":"b","shareId":"has spaces","kind":"video"}',
      '{"type":"welcome","protocolVersion":6,"you":{"id":"a","displayName":"y","isVisitor":true,"connected":true},"peers":[],"producers":[{"peerId":"b","producerId":"p1","kind":"video"}]}',
      '{"type":"error","code":"made-up"}',
      '{"type":"error"}',
      '{"type":"totally-new"}',
    ];

    for (const frame of badFrames) {
      expect(parseServerMessage(frame)).toBeNull();
    }
  });
});

describe("heartbeat (ROOM4)", () => {
  /** A controllable clock: the heartbeat's math reads this, the test
   * moves it. Real timers run the (tiny) intervals. */
  function welcome(ping: {
    intervalMs: number;
    timeoutMs: number;
    now: () => number;
  }): {
    socket: FakeWebSocket;
    roomSocket: RoomSocket;
  } {
    const roomSocket = connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      NOOP_HANDLERS,
      FAKE_WEBSOCKET,
      { ping },
    );
    const socket = lastSocket();
    socket.open();
    socket.receive({
      type: "welcome",
      protocolVersion: PROTOCOL_VERSION,
      you: {
        id: "aaaa",
        displayName: "quiet-falcon",
        isVisitor: true,
        connected: true,
      },
      peers: [],
      producers: [],
    });

    return { socket, roomSocket };
  }

  it("pings once joined, on the interval", async () => {
    const { socket } = welcome({
      intervalMs: 5,
      timeoutMs: 1_000,
      now: () => 0,
    });

    await vi.waitFor(() =>
      expect(
        socket.sent.filter((f) => f.includes('"ping"')).length,
      ).toBeGreaterThanOrEqual(2),
    );
  });

  it("never pings before the welcome (pre-join frames are policy errors)", async () => {
    connectToRoom(ROOM_ID, "quiet-falcon", NOOP_HANDLERS, FAKE_WEBSOCKET, {
      ping: { intervalMs: 5, timeoutMs: 1_000, now: () => 0 },
    });
    const socket = lastSocket();
    socket.open();

    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(socket.sent.some((f) => f.includes('"ping"'))).toBe(false);
  });

  it("closes a silent peer and tells the loop before waiting for TCP", async () => {
    const clock = { t: 1_000 };
    const unresponsive = vi.fn();
    const roomSocket = connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      NOOP_HANDLERS,
      FAKE_WEBSOCKET,
      {
        ping: { intervalMs: 5, timeoutMs: 50, now: () => clock.t },
        onUnresponsive: unresponsive,
      },
    );
    const socket = lastSocket();
    socket.open();
    socket.receive({
      type: "welcome",
      protocolVersion: PROTOCOL_VERSION,
      you: {
        id: "aaaa",
        displayName: "quiet-falcon",
        isVisitor: true,
        connected: true,
      },
      peers: [],
      producers: [],
    });

    clock.t = 2_000; // silence past the 50 ms timeout

    await vi.waitFor(() => expect(unresponsive).toHaveBeenCalled());
    expect(socket.isClosed).toBe(true);
    // The rotation close is tagged (ROOM4b): the server must read
    // link trouble, never a deliberate leave.
    expect(socket.closeCode).toBe(4002);
    roomSocket.close();
  });

  it("any inbound frame is life — pongs reset the clock", async () => {
    let clock = 1_000;
    let closed = false;
    const roomSocket = connectToRoom(
      ROOM_ID,
      "quiet-falcon",
      { ...NOOP_HANDLERS, onClosed: () => (closed = true) },
      FAKE_WEBSOCKET,
      { ping: { intervalMs: 5, timeoutMs: 60, now: () => clock } },
    );
    const socket = lastSocket();
    socket.open();
    socket.receive({
      type: "welcome",
      protocolVersion: PROTOCOL_VERSION,
      you: {
        id: "aaaa",
        displayName: "quiet-falcon",
        isVisitor: true,
        connected: true,
      },
      peers: [],
      producers: [],
    });

    clock = 1_040; // 40 ms of silence…
    socket.receive({ type: "pong" }); // …broken by the pong
    clock = 1_070; // 30 ms since the pong: alive

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(closed).toBe(false);
    roomSocket.close();
  });
});

describe("openRoomSession — the retry loop (ROOM4)", () => {
  /** Scheduled retries the test fires by hand — no real waiting. */
  type FakeDelay = { ms: number; run: () => void; cancelled: boolean };

  function loop(handlers: {
    onReconnecting: (deadline: number) => void;
    onJoined?: (welcome: WelcomeMessage) => void;
    onRejected?: (code: string) => void;
    onClosed?: () => void;
    onChat?: (message: ChatSentMessage) => void;
  }): {
    delays: FakeDelay[];
    clock: { t: number };
    session: RoomSocket;
  } {
    const delays: FakeDelay[] = [];
    const clock = { t: 10_000 };

    const session = openRoomSession(
      ROOM_ID,
      "quiet-falcon",
      {
        ...NOOP_HANDLERS,
        onJoined: handlers.onJoined ?? (() => {}),
        onRejected:
          handlers.onRejected ??
          ((code) => {
            void code;
          }),
        onClosed: handlers.onClosed ?? (() => {}),
        onChat: handlers.onChat ?? (() => {}),
        onReconnecting: handlers.onReconnecting,
      },
      FAKE_WEBSOCKET,
      {
        backoffMs: [1_000, 2_000, 4_000, 8_000],
        giveUpMs: 60_000,
        now: () => clock.t,
        delay: (ms, run) => {
          const entry: FakeDelay = {
            ms,
            run: () => {
              entry.cancelled = true;
              run();
            },
            cancelled: false,
          };
          delays.push(entry);

          return () => {
            entry.cancelled = true;
          };
        },
      },
    );

    return { delays, clock, session };
  }

  /** Fires the oldest uncancelled scheduled retry. */
  function runNextDelay(delays: FakeDelay[]): void {
    const next = delays.find((d) => !d.cancelled);
    if (!next) throw new Error("no retry scheduled");
    next.run();
  }

  function welcomeSocket(socket: FakeWebSocket, token: string | null): void {
    socket.open();
    socket.receive({
      type: "welcome",
      protocolVersion: PROTOCOL_VERSION,
      you: {
        id: "aaaa",
        displayName: "quiet-falcon",
        isVisitor: true,
        connected: true,
      },
      peers: [],
      producers: [],
      ...(token !== null ? { resumeToken: token } : {}),
    });
  }

  it("carries the resume token from the last welcome onto the next join", () => {
    const { delays } = loop({ onReconnecting: () => {} });
    welcomeSocket(lastSocket(), "tok-9");

    lastSocket().close(); // drop
    expect(delays.map((d) => d.ms)).toEqual([1_000]);

    runNextDelay(delays); // 1 s backoff elapses
    const retry = lastSocket();
    retry.open();

    expect(JSON.parse(retry.sent[0]!)).toMatchObject({
      type: "join",
      resumeToken: "tok-9",
    });
  });

  it("backs off 1s → 2s → 4s → 8s cap across failed attempts", () => {
    const { delays } = loop({ onReconnecting: () => {} });

    for (let i = 0; i < 5; i++) {
      lastSocket().close(); // every attempt dies unwelcomed
      runNextDelay(delays);
    }

    expect(delays.map((d) => d.ms)).toEqual([
      1_000, 2_000, 4_000, 8_000, 8_000,
    ]);
  });

  it("a welcome resets the outage: fresh backoff, fresh deadline", () => {
    const deadlines: number[] = [];
    const { delays, clock } = loop({
      onReconnecting: (deadline) => deadlines.push(deadline),
    });

    welcomeSocket(lastSocket(), null);
    lastSocket().close();
    runNextDelay(delays);
    welcomeSocket(lastSocket(), null); // attempt 2 lands
    lastSocket().close(); // a NEW outage

    expect(delays.map((d) => d.ms)).toEqual([1_000, 1_000]);
    expect(deadlines[1]).toBe(clock.t + 60_000);
  });

  it("gives up (one room-level close) once the deadline passes", () => {
    const closed = vi.fn();
    const { delays, clock } = loop({
      onReconnecting: () => {},
      onClosed: closed,
    });

    welcomeSocket(lastSocket(), null);
    lastSocket().close(); // outage starts at t=10_000; deadline 70_000
    runNextDelay(delays); // attempt 2 spawns — and is NOT welcomed

    clock.t = 10_000 + 60_500; // past the give-up deadline
    lastSocket().close(); // attempt 2 dies unwelcomed → out of road

    expect(closed).toHaveBeenCalledTimes(1);

    // And it stays dead: the finished loop ignores even direct pokes.
    const total = delays.length;
    lastSocket().close();
    expect(delays).toHaveLength(total);
  });

  it("server-restarting is a head start, not a verdict", () => {
    const rejected = vi.fn();
    const reconnecting = vi.fn();
    const { delays } = loop({
      onReconnecting: reconnecting,
      onRejected: rejected,
    });

    const socket = lastSocket();
    welcomeSocket(socket, null);
    socket.receive({ type: "error", code: "server-restarting" });

    expect(rejected).not.toHaveBeenCalled();
    expect(reconnecting).toHaveBeenCalledTimes(1);

    socket.close(); // the sweep's promised close
    expect(delays.map((d) => d.ms)).toEqual([1_000]);
  });

  it("fatal verdicts stop the loop — reconnect can't fix them", () => {
    const rejected = vi.fn();
    const { delays } = loop({
      onReconnecting: () => {},
      onRejected: rejected,
    });

    const socket = lastSocket();
    welcomeSocket(socket, null);
    socket.receive({ type: "error", code: "room-not-found" });
    socket.close();

    expect(rejected).toHaveBeenCalledWith("room-not-found");
    expect(delays).toHaveLength(0);
  });

  it("close() ends the session and cancels the pending retry", () => {
    const { delays, session } = loop({ onReconnecting: () => {} });
    welcomeSocket(lastSocket(), null);
    lastSocket().close();

    const before = FakeWebSocket.instances.length;
    session.close();
    expect(delays.every((d) => d.cancelled)).toBe(true);

    // A cancelled delay spawns nothing even if its moment "arrives".
    const scheduled = delays.filter((d) => !d.cancelled).length;
    expect(scheduled).toBe(0);
    expect(FakeWebSocket.instances).toHaveLength(before);
  });

  it("leave() receipts the seat via keepalive beacon, then closes 1000", () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    try {
      const { session } = loop({ onReconnecting: () => {} });
      welcomeSocket(lastSocket(), "tok-latest");

      session.leave();

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0]!;

      expect(url).toBe(`/api/rooms/${ROOM_ID}/leave`);
      expect(init.keepalive).toBe(true);
      expect(JSON.parse(init.body)).toEqual({ resumeToken: "tok-latest" });

      // Belt and braces: the 1000 close rides too — if the frame
      // survives page death (Electron often flushes it), the ws
      // path tears the seat down just the same.
      expect(lastSocket().closeCode).toBe(1000);
      expect(lastSocket().isClosed).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("a superseded attempt's late close cannot derail the loop", () => {
    const { delays } = loop({ onReconnecting: () => {} });

    const first = lastSocket();
    welcomeSocket(first, null);
    first.close(); // outage; retry scheduled
    runNextDelay(delays);

    const second = lastSocket();
    welcomeSocket(second, null);

    first.close(); // the dead socket's onclose finally arrives — stale

    // The live attempt is `second`; dropping IT schedules the next retry.
    second.close();
    expect(delays.map((d) => d.ms)).toEqual([1_000, 1_000]);
  });

  it("proxies chat() to the current attempt only", () => {
    const { session, delays } = loop({ onReconnecting: () => {} });

    const first = lastSocket();
    welcomeSocket(first, null);
    first.close(); // outage; retry scheduled
    runNextDelay(delays);

    const second = lastSocket();
    second.open();

    session.chat("hello");

    expect(second.sent.at(-1)).toBe(
      JSON.stringify({ type: "chat", text: "hello" }),
    );
    expect(first.sent).toHaveLength(1); // its join alone — nothing lands on a dead attempt
  });

  it("a superseded attempt's chat-sent cannot reach the log", () => {
    const seen: string[] = [];
    const { delays } = loop({
      onReconnecting: () => {},
      onChat: (message) => seen.push(message.text),
    });

    const first = lastSocket();
    welcomeSocket(first, null);
    first.close(); // outage; retry scheduled
    runNextDelay(delays);

    const second = lastSocket();
    welcomeSocket(second, null);

    first.receive({ ...CHAT_SENT, text: "stale" }); // the dead socket's frame — generation-stale
    second.receive({ ...CHAT_SENT, text: "live" });

    expect(seen).toEqual(["live"]);
  });
});
