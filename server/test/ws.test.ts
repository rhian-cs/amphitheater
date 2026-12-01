import {
  type ChatSentMessage,
  MAX_CHAT_LENGTH,
  PROTOCOL_VERSION,
  RATE_LIMIT_MAX_MESSAGES,
  type ErrorMessage,
  type PeerDisconnectedMessage,
  type PeerJoinedMessage,
  type PeerLeftMessage,
  type PeerReconnectedMessage,
  type PeerRenamedMessage,
  type PongMessage,
  type ServerMessage,
  type WelcomeMessage,
} from "@amphi/shared/protocol";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { AppOptions } from "../src/app.js";
import { bootstrapAdmin, BOOTSTRAP_PASSWORD, buildTestApp } from "./helpers.js";

/**
 * Real sockets against a listening server: light-my-request cannot
 * perform a ws upgrade, so these boot the app on an ephemeral port
 * instead of using app.inject().
 */

const apps: FastifyInstance[] = [];
const clients: WebSocket[] = [];
let baseUrl = "";
let sessionCookie = "";

async function startServer(
  opts: Partial<AppOptions> = {},
): Promise<FastifyInstance> {
  const { app } = await buildTestApp(opts);
  sessionCookie = await bootstrapAdmin(app);

  await app.listen({ host: "127.0.0.1", port: 0 });
  const [address] = app.addresses();

  if (!address) throw new Error("server did not report a listen address");

  apps.push(app);
  baseUrl = `ws://127.0.0.1:${address.port}`;

  return app;
}

async function createRoom(app: FastifyInstance): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/rooms",
    headers: { cookie: sessionCookie },
  });

  return response.json().id;
}

function connect(roomId: string, headers?: Record<string, string>): WebSocket {
  // Same-origin by default (the legit path); rejection tests override.
  const origin = `http://${baseUrl.slice("ws://".length)}`;
  const socket = new WebSocket(`${baseUrl}/api/rooms/${roomId}/ws`, {
    headers: { origin, ...headers },
  });

  clients.push(socket);

  return socket;
}

function opened(socket: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
}

function nextMessage<T = ServerFrame>(socket: WebSocket): Promise<T> {
  return new Promise((resolve) => {
    socket.once("message", (data: Buffer) =>
      resolve(JSON.parse(data.toString())),
    );
  });
}

function nextClose(socket: WebSocket): Promise<number> {
  return new Promise((resolve) => {
    socket.once("close", (code: number) => resolve(code));
  });
}

/** Type-filtered read for noisy links (ROOM3): skips frames of other
 * types — on a heartbeat-kept link those are the witness's own pongs. */
async function nextFrameOf<T extends ServerMessage["type"]>(
  socket: WebSocket,
  type: T,
): Promise<Extract<ServerMessage, { type: T }>> {
  for (;;) {
    const frame = await nextMessage<ServerMessage>(socket);

    if (frame.type === type) {
      return frame as Extract<ServerMessage, { type: T }>;
    }
  }
}

function closed(socket: WebSocket): Promise<void> {
  return new Promise((resolve) => {
    if (socket.readyState === WebSocket.CLOSED) return resolve();

    socket.once("close", () => resolve());
    // ROOM4b: bare close() sends NO code (1005 = ambiguous → grace);
    // a deliberate leave in a test says 1000, like a browser does.
    socket.close(1000);
  });
}

/** ROOM4b's honest drop simulation: terminate() destroys the transport
 * with NO close frame, so the server sees 1006 — link trouble, grace —
 * where a plain close() would read 1000 = deliberate leave. */
function severed(socket: WebSocket): void {
  socket.terminate();
}

async function joinRoom(
  roomId: string,
  displayName = "quiet-falcon",
  opts: { cookie?: string; resumeToken?: string } = {},
): Promise<{ socket: WebSocket; welcome: WelcomeMessage }> {
  const socket = connect(
    roomId,
    opts.cookie ? { cookie: opts.cookie } : undefined,
  );

  await opened(socket);
  socket.send(
    JSON.stringify({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      displayName,
      ...(opts.resumeToken !== undefined
        ? { resumeToken: opts.resumeToken }
        : {}),
    }),
  );

  return { socket, welcome: await nextMessage<WelcomeMessage>(socket) };
}

type ServerFrame = ServerMessage;

afterEach(async () => {
  await Promise.allSettled(clients.splice(0).map(closed));
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe("ws room core (2c-1)", () => {
  it("welcomes the first peer with the protocol version and an empty room", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { welcome } = await joinRoom(roomId);

    expect(welcome.type).toBe("welcome");
    expect(welcome.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(welcome.you.id).toMatch(/^[0-9a-f]{16}$/);
    expect(welcome.you.isVisitor).toBe(true);
    expect(welcome.peers).toEqual([]);
  });

  it("tells newcomers who is here and tells everyone who arrives", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const second = await joinRoom(roomId, "bold-lynx");

    expect(second.welcome.peers).toEqual([
      {
        id: first.welcome.you.id,
        displayName: "amber-otter",
        isVisitor: true,
        connected: true,
      },
    ]);

    const announced = await nextMessage<PeerJoinedMessage>(first.socket);

    expect(announced.type).toBe("peer-joined");
    expect(announced.peer.id).toBe(second.welcome.you.id);
    expect(announced.peer.displayName).toBe("bold-lynx");
    expect(announced.peer.isVisitor).toBe(true);
  });

  it("announces a drop as peer-disconnected, then peer-left at grace expiry", async () => {
    const app = await startServer({ graceMs: 60 });
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId);
    const second = await joinRoom(roomId);

    severed(first.socket);

    // Task 11: the drop itself only flags the seat — the peer's roster
    // entry lives on through the grace window.
    const dropped = await nextMessage<PeerDisconnectedMessage>(second.socket);

    expect(dropped).toEqual({
      type: "peer-disconnected",
      peerId: first.welcome.you.id,
    });

    // …and the window's expiry runs the old full cascade.
    const left = await nextMessage<PeerLeftMessage>(second.socket);

    expect(left).toEqual({ type: "peer-left", peerId: first.welcome.you.id });
  });

  it("rejects unknown or malformed room ids as room-not-found", async () => {
    await startServer();

    for (const badId of ["0123456789abcdef", "not-a-room-id"]) {
      const socket = connect(badId);

      // The server pushes the rejection the instant the upgrade finishes,
      // so listeners must be in place before `open` resolves (same-tick burst).
      const error = nextMessage<ErrorMessage>(socket);
      const closeCode = nextClose(socket);

      await opened(socket);

      expect(await error).toEqual({ type: "error", code: "room-not-found" });
      expect(await closeCode).toBe(1008);
    }
  });

  it("rejects a protocol mismatch with a clean upgrade error", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const socket = connect(roomId);
    const closeCode = nextClose(socket);

    await opened(socket);
    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION + 1,
        displayName: "quiet-falcon",
      }),
    );

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "protocol-mismatch" });
    expect(await closeCode).toBe(1008);
  });

  it("rejects a first frame that is not a valid join", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);

    const badJoins = [
      "hello there",
      '{"type":"nope"}',
      '{"type":"join"}',
      '{"type":"join","protocolVersion":2}',
      '{"type":"join","protocolVersion":2,"displayName":""}',
      `{"type":"join","protocolVersion":2,"displayName":"${"a".repeat(33)}"}`,
      '{"type":"join","protocolVersion":2,"displayName":" padded "}',
      '{"type":"join","protocolVersion":2,"displayName":"bad\\u0000name"}',
    ];

    for (const garbage of badJoins) {
      const socket = connect(roomId);
      const closeCode = nextClose(socket);

      await opened(socket);
      socket.send(garbage);

      const error = await nextMessage<ErrorMessage>(socket);

      expect(error).toEqual({ type: "error", code: "invalid-message" });
      expect(await closeCode).toBe(1008);
    }
  });

  it("rejects a post-join join (only rename may follow join)", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);
    const closeCode = nextClose(socket);

    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "quiet-falcon",
      }),
    );

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "invalid-message" });
    expect(await closeCode).toBe(1008);
  });

  it("caps room membership at maxPeers", async () => {
    const app = await startServer({ maxPeers: 2 });
    const roomId = await createRoom(app);

    await joinRoom(roomId);
    await joinRoom(roomId);

    const socket = connect(roomId);
    const closeCode = nextClose(socket);

    await opened(socket);
    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "quiet-falcon",
      }),
    );

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "room-full" });
    expect(await closeCode).toBe(1008);
  });

  it("closes an oversized frame without processing it", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);

    socket.send(Buffer.alloc(200 * 1024, 1));

    // ws enforces maxPayload itself: close 1009, handler never runs.
    expect(await nextClose(socket)).toBe(1009);
  });

  it("reflects live peerCount in GET /api/rooms/:id", async () => {
    const app = await startServer({ graceMs: 60 });
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId);
    const second = await joinRoom(roomId);

    const before = await app.inject({
      method: "GET",
      url: `/api/rooms/${roomId}`,
    });

    expect(before.json().peerCount).toBe(2);

    severed(first.socket);
    // The grace window counts the detached peer as seated; expiry is
    // what frees the seat — peer-left says it happened.
    await nextMessage<PeerDisconnectedMessage>(second.socket);
    await nextMessage<PeerLeftMessage>(second.socket);

    const after = await app.inject({
      method: "GET",
      url: `/api/rooms/${roomId}`,
    });

    expect(after.json().peerCount).toBe(1);
  });

  it("closes cross-origin upgrades before any room state is touched", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const socket = connect(roomId, { origin: "http://evil.example" });

    // Rejection is immediate — listeners must exist before `open` (same-tick burst).
    const closeCode = nextClose(socket);

    await opened(socket);

    expect(await closeCode).toBe(1008);
  });

  it("closes origin-less (non-browser) upgrades", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    // `ws` sends no Origin unless told to — exactly the non-browser case.
    const socket = new WebSocket(`${baseUrl}/api/rooms/${roomId}/ws`);

    clients.push(socket);

    const closeCode = nextClose(socket);

    await opened(socket);

    expect(await closeCode).toBe(1008);
  });

  it("admits the configured dev origin (Vite on :5173) despite the host mismatch", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const socket = connect(roomId, { origin: "http://localhost:5173" });

    await opened(socket);
    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "quiet-falcon",
      }),
    );

    const welcome = await nextMessage<WelcomeMessage>(socket);

    expect(welcome.type).toBe("welcome");
    expect(welcome.peers).toEqual([]);
  });

  it("refuses the retired desktop origin (app://shell) — no special standing", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const socket = connect(roomId, { origin: "app://shell" });

    const closeCode = nextClose(socket);

    await opened(socket);

    expect(await closeCode).toBe(1008);
  });

  it("admits extra origins from the allowlist option", async () => {
    const app = await startServer({ allowedOrigins: ["http://desktop.local"] });
    const roomId = await createRoom(app);
    const socket = connect(roomId, { origin: "http://desktop.local" });

    await opened(socket);
    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "quiet-falcon",
      }),
    );

    const welcome = await nextMessage<WelcomeMessage>(socket);

    expect(welcome.type).toBe("welcome");
  });

  it("closes sockets that never complete the join handshake", async () => {
    const app = await startServer({ joinTimeoutMs: 60 });
    const roomId = await createRoom(app);
    const socket = connect(roomId);

    await opened(socket);

    expect(await nextClose(socket)).toBe(1008);
  });

  it("lets a joined peer outlive the join timeout", async () => {
    const app = await startServer({ joinTimeoutMs: 80 });
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);

    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(socket.readyState).toBe(WebSocket.OPEN);
  });
});

describe("identity: display names + rename (2d)", () => {
  it("echoes a rename to its author and announces it to everyone else", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const second = await joinRoom(roomId, "bold-lynx");

    // Drain the peer-joined that second's join queued on first's socket.
    await nextMessage<PeerJoinedMessage>(first.socket);

    first.socket.send(
      JSON.stringify({ type: "rename", displayName: "swift-heron" }),
    );

    const selfEcho = await nextMessage<PeerRenamedMessage>(first.socket);
    const told = await nextMessage<PeerRenamedMessage>(second.socket);

    expect(selfEcho).toEqual({
      type: "peer-renamed",
      peerId: first.welcome.you.id,
      displayName: "swift-heron",
    });
    expect(told).toEqual(selfEcho);
  });

  it("shows later joiners the renamed peer", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");

    first.socket.send(
      JSON.stringify({ type: "rename", displayName: "swift-heron" }),
    );
    await nextMessage<PeerRenamedMessage>(first.socket); // drain the echo

    const latecomer = await joinRoom(roomId);

    expect(latecomer.welcome.peers).toEqual([
      {
        id: first.welcome.you.id,
        displayName: "swift-heron",
        isVisitor: true,
        connected: true,
      },
    ]);
  });

  it("rejects a rename with an invalid name", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);
    const closeCode = nextClose(socket);

    socket.send(JSON.stringify({ type: "rename", displayName: "" }));

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "invalid-message" });
    expect(await closeCode).toBe(1008);
  });

  it("rate-limits a flood of valid renames", async () => {
    // Frozen clock: the 10 s window never slides, so the count alone
    // decides — deterministic without fake timers.
    const app = await startServer({ now: () => 1_000 });
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);
    const closeCode = nextClose(socket);

    for (let i = 0; i < RATE_LIMIT_MAX_MESSAGES; i++) {
      socket.send(
        JSON.stringify({ type: "rename", displayName: `bold-lynx-${i}` }),
      );
    }

    socket.send(
      JSON.stringify({ type: "rename", displayName: "one-too-many" }),
    );

    // The whole burst can land in one event-loop turn (2c lesson): a
    // standing collector, not once-per-await, or frames get dropped.
    const frames: ServerFrame[] = [];
    socket.on("message", (data: Buffer) => {
      frames.push(JSON.parse(data.toString()));
    });

    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(frames.filter((f) => f.type === "peer-renamed")).toHaveLength(
      RATE_LIMIT_MAX_MESSAGES,
    );
    expect(frames.at(-1)).toEqual({
      type: "error",
      code: "rate-limited",
    });
    expect(await closeCode).toBe(1008);
  });
});

describe("identity: visitor badge + account joins (L3)", () => {
  it("stamps a cookie account join with the account name — whatever it asked to be called", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);

    // The client asks to be called "quiet-falcon"; the server's
    // answer is the account's wire name ("Root" — bootstrapAdmin
    // signs up with name "Root", username "root").
    const { welcome } = await joinRoom(roomId, "quiet-falcon", {
      cookie: sessionCookie,
    });

    expect(welcome.you.displayName).toBe("Root");
    expect(welcome.you.isVisitor).toBe(false);
  });

  it("announces the account join unbadged; visitors wear the tag", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);

    const visitor = await joinRoom(roomId, "amber-otter");
    const account = await joinRoom(roomId, "quiet-falcon", {
      cookie: sessionCookie,
    });

    const announced = await nextMessage<PeerJoinedMessage>(visitor.socket);

    expect(announced.peer).toEqual({
      id: account.welcome.you.id,
      displayName: "Root",
      isVisitor: false,
      connected: true,
    });

    // The account sees the visitor badged — spoofing "Root" as a
    // visitor can never look like the account.
    expect(account.welcome.peers).toEqual([
      {
        id: visitor.welcome.you.id,
        displayName: "amber-otter",
        isVisitor: true,
        connected: true,
      },
    ]);
  });

  it("resolves a browser account from the upgrade cookie (L3)", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);

    // The browser shape: no token in the join frame — the session
    // cookie rides the ws upgrade itself.
    const socket = connect(roomId, { cookie: sessionCookie });

    await opened(socket);
    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "quiet-falcon",
      }),
    );

    const welcome = await nextMessage<WelcomeMessage>(socket);

    expect(welcome.you.displayName).toBe("Root");
    expect(welcome.you.isVisitor).toBe(false);
  });

  it("joins as a visitor when the cookie no longer resolves", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);

    // A stale sign-in must degrade to a visitor join, not a rejection:
    // the room is a capability, the credential is only an upgrade offer.
    const { welcome } = await joinRoom(roomId, "amber-otter", {
      cookie: "better-auth.session_token=stale-token",
    });

    expect(welcome.you.displayName).toBe("amber-otter");
    expect(welcome.you.isVisitor).toBe(true);
  });

  it("refuses a rename from an account join — the stamped name stands", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);

    const { socket } = await joinRoom(roomId, "quiet-falcon", {
      cookie: sessionCookie,
    });
    const closeCode = nextClose(socket);

    socket.send(JSON.stringify({ type: "rename", displayName: "spoofed" }));

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "invalid-state" });
    expect(await closeCode).toBe(1008);
  });

  it("rejects a second frame while the join is still resolving", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const socket = connect(roomId, { cookie: sessionCookie });

    await opened(socket);

    // Two frames before any welcome: the cookie join resolves through
    // the real DB (a genuine async gap), and the early frame must not
    // be treated as a second join attempt.
    const closeCode = nextClose(socket);

    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "quiet-falcon",
      }),
    );
    socket.send(JSON.stringify({ type: "rename", displayName: "swift-heron" }));

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "invalid-message" });
    expect(await closeCode).toBe(1008);
  });
});

describe("close-code honesty (ROOM4b)", () => {
  it("a clean close (1000) is a deliberate leave — no grace ghost", async () => {
    const app = await startServer({ graceMs: 60_000 });
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    await closed(first.socket); // plain close = code 1000

    // peer-left, immediately — never peer-disconnected, never a
    // grace-window ghost row for a seat that chose to go.
    const left = await nextMessage<PeerLeftMessage>(witness.socket);

    expect(left).toEqual({ type: "peer-left", peerId: first.welcome.you.id });

    const after = await app.inject({
      method: "GET",
      url: `/api/rooms/${roomId}`,
    });

    expect(after.json().peerCount).toBe(1);
  });

  it("Going Away (1001 — tab close, navigation) leaves just the same", async () => {
    const app = await startServer({ graceMs: 60_000 });
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    first.socket.close(1001, "going away");

    const left = await nextMessage<PeerLeftMessage>(witness.socket);

    expect(left).toEqual({ type: "peer-left", peerId: first.welcome.you.id });
  });

  it("the client's retry close (4002) opens grace like a broken link", async () => {
    const app = await startServer({ graceMs: 60 });
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    first.socket.close(4002, "retrying");

    // Link trouble, not a leave: the seat waits out grace, then goes.
    const dropped = await nextMessage<PeerDisconnectedMessage>(witness.socket);

    expect(dropped.peerId).toBe(first.welcome.you.id);

    const left = await nextMessage<PeerLeftMessage>(witness.socket);

    expect(left).toEqual({ type: "peer-left", peerId: first.welcome.you.id });
  });

  it("a leave receipt (keepalive beacon) tears the seat down at once", async () => {
    const app = await startServer({ graceMs: 60_000 });
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    // What pagehide sends when a window dies: a tiny POST carrying
    // the seat's current token — no ws close frame ever arrives.
    const receipt = await app.inject({
      method: "POST",
      url: `/api/rooms/${roomId}/leave`,
      payload: { resumeToken: first.welcome.resumeToken },
    });

    expect(receipt.statusCode).toBe(204);

    const left = await nextMessage<PeerLeftMessage>(witness.socket);

    expect(left).toEqual({ type: "peer-left", peerId: first.welcome.you.id });

    const after = await app.inject({
      method: "GET",
      url: `/api/rooms/${roomId}`,
    });

    expect(after.json().peerCount).toBe(1);
  });

  it("leave receipts miss silently — wrong token, unknown room, no body", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    for (const miss of [
      { url: `/api/rooms/${roomId}/leave`, payload: { resumeToken: "nope" } },
      {
        url: "/api/rooms/0123456789abcdef/leave",
        payload: { resumeToken: "x" },
      },
      { url: `/api/rooms/${roomId}/leave`, payload: {} },
    ]) {
      const reply = await app.inject({
        method: "POST",
        url: miss.url,
        payload: miss.payload,
      });

      expect(reply.statusCode).toBe(204);
    }

    // Nothing tore down: no frame reached the witness, and the seat
    // still stands in the public count.
    let heard = false;
    witness.socket.on("message", () => {
      heard = true;
    });

    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(heard).toBe(false);

    const room = await app.inject({
      method: "GET",
      url: `/api/rooms/${roomId}`,
    });

    expect(room.json().peerCount).toBe(2);
  });

  it("rejoin after a deliberate leave shows one row — no duplicate ghost", async () => {
    const app = await startServer({ graceMs: 60_000 });
    const roomId = await createRoom(app);
    const witness = await joinRoom(roomId, "bold-lynx");
    const first = await joinRoom(roomId, "amber-otter");

    await closed(first.socket); // tab close…
    await nextMessage<PeerLeftMessage>(witness.socket);

    // …and back again: a reload mints a fresh identity (token is
    // memory-per-mount by design), so the roster must show ONE
    // amber-otter — the ghost must not outlive the round trip.
    await joinRoom(roomId, "amber-otter");
    const announced = await nextMessage<PeerJoinedMessage>(witness.socket);

    expect(announced.peer.displayName).toBe("amber-otter");

    const snapshot = await joinRoom(roomId, "third-lynx");

    expect(
      snapshot.welcome.peers.filter(
        (peer) => peer.displayName === "amber-otter",
      ),
    ).toHaveLength(1);
  });
});

describe("grace + resume + heartbeat (ROOM3)", () => {
  it("hands every joiner an opaque resume token", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { welcome } = await joinRoom(roomId);

    expect(welcome.resumeToken).toMatch(/^[0-9a-f]{32}$/);
  });

  it("resumes a dropped peer into its own seat", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    severed(first.socket);
    const dropped = await nextMessage<PeerDisconnectedMessage>(witness.socket);

    expect(dropped.peerId).toBe(first.welcome.you.id);

    // The token re-attaches: same peerId, same name, NEW token.
    const resumed = await joinRoom(roomId, "whoever-i-claim-now", {
      resumeToken: first.welcome.resumeToken,
    });

    expect(resumed.welcome.you.id).toBe(first.welcome.you.id);
    // A resume is a re-attach, not a new identity negotiation — the
    // client-sent display name is ignored on purpose.
    expect(resumed.welcome.you.displayName).toBe("amber-otter");
    expect(resumed.welcome.resumeToken).toMatch(/^[0-9a-f]{32}$/);
    expect(resumed.welcome.resumeToken).not.toBe(first.welcome.resumeToken);

    // The room learns the seat is live again — not that someone new
    // arrived.
    const back = await nextMessage<PeerReconnectedMessage>(witness.socket);

    expect(back).toEqual({
      type: "peer-reconnected",
      peerId: first.welcome.you.id,
    });

    // And a newcomer after the resume sees the seat attached.
    const late = await joinRoom(roomId);

    expect(late.welcome.peers).toEqual([
      expect.objectContaining({ id: first.welcome.you.id, connected: true }),
      expect.objectContaining({ id: witness.welcome.you.id, connected: true }),
    ]);
  });

  it("shows an in-grace peer as connected: false in the welcome snapshot", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    severed(first.socket);
    await nextMessage<PeerDisconnectedMessage>(witness.socket);

    const late = await joinRoom(roomId);

    expect(late.welcome.peers).toEqual([
      expect.objectContaining({ id: first.welcome.you.id, connected: false }),
      expect.objectContaining({ id: witness.welcome.you.id, connected: true }),
    ]);
  });

  it("treats an unknown token as a plain fresh join", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    const stranger = await joinRoom(roomId, "swift-heron", {
      resumeToken: "0".repeat(32),
    });

    expect(stranger.welcome.you.id).not.toBe(first.welcome.you.id);

    // The room sees an arrival, not a resume.
    const announced = await nextMessage<PeerJoinedMessage>(witness.socket);

    expect(announced.peer.id).toBe(stranger.welcome.you.id);
  });

  it("refuses to resume a seat that is still attached", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    // A second client presenting the LIVE peer's token: duplicate or
    // leak — either way the seat is not resumable while attached, and
    // the joiner gets a fresh identity instead.
    const twin = await joinRoom(roomId, "twin", {
      resumeToken: first.welcome.resumeToken,
    });

    expect(twin.welcome.you.id).not.toBe(first.welcome.you.id);

    const announced = await nextMessage<PeerJoinedMessage>(witness.socket);

    expect(announced.peer.id).toBe(twin.welcome.you.id);
  });

  it("answers a ping with a pong", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);

    socket.send(JSON.stringify({ type: "ping" }));

    const pong = await nextMessage<PongMessage>(socket);

    expect(pong).toEqual({ type: "pong" });
  });

  it("terminates a joined peer that goes silent (half-open)", async () => {
    const app = await startServer({
      heartbeatIntervalMs: 20,
      pongTimeoutMs: 100,
    });
    const roomId = await createRoom(app);
    const silent = await joinRoom(roomId, "amber-otter");
    const witness = await joinRoom(roomId, "bold-lynx");

    // A healthy v5 client pings — the witness must keep its own link
    // alive while it watches the silent peer get what silence earns.
    const heartbeats = setInterval(() => {
      witness.socket.send(JSON.stringify({ type: "ping" }));
    }, 40);

    try {
      const dropped = await nextFrameOf(witness.socket, "peer-disconnected");

      expect(dropped.peerId).toBe(silent.welcome.you.id);
    } finally {
      clearInterval(heartbeats);
    }
  }, 10_000);

  it("keeps a pinging peer alive across watchdog sweeps", async () => {
    const app = await startServer({
      heartbeatIntervalMs: 20,
      pongTimeoutMs: 150,
    });
    const roomId = await createRoom(app);
    const pinger = await joinRoom(roomId, "amber-otter");

    // Ping well past several watchdog windows: every frame resets the
    // liveness clock, and the pong proves the link (and the seat) is
    // still very much alive.
    for (let i = 0; i < 6; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      pinger.socket.send(JSON.stringify({ type: "ping" }));
      expect(await nextMessage<PongMessage>(pinger.socket)).toEqual({
        type: "pong",
      });
    }
  });

  it("closes room sockets with server-restarting on shutdown", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);

    const error = nextMessage<ErrorMessage>(socket);
    const closeCode = nextClose(socket);

    await app.close(); // the onClose hook fans out before the rest

    expect(await error).toEqual({ type: "error", code: "server-restarting" });
    expect(await closeCode).toBe(4001);
  });
});

describe("chat relay (task 13)", () => {
  it("relays to everyone in the room, author included, stamped by the server", async () => {
    // Frozen clock: sentAt is the server's, and here it is exactly 1000.
    const app = await startServer({ now: () => 1_000 });
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const second = await joinRoom(roomId, "bold-lynx");

    // Drain the peer-joined that second's join queued on first's socket.
    await nextMessage<PeerJoinedMessage>(first.socket);

    first.socket.send(JSON.stringify({ type: "chat", text: "hello room" }));

    const [selfEcho, told] = await Promise.all([
      nextMessage<ChatSentMessage>(first.socket),
      nextMessage<ChatSentMessage>(second.socket),
    ]);

    expect(selfEcho).toEqual({
      type: "chat-sent",
      peerId: first.welcome.you.id,
      displayName: "amber-otter",
      isVisitor: true,
      text: "hello room",
      sentAt: 1_000,
    });
    expect(told).toEqual(selfEcho);
  });

  it("is not a media request in disguise — one frame back, the socket still open", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);

    // A standing collector: the old deny-list let a new frame type fall
    // into the media switch and vanish; now exactly one frame comes back.
    const frames: ServerFrame[] = [];
    socket.on("message", (data: Buffer) => {
      frames.push(JSON.parse(data.toString()));
    });

    socket.send(JSON.stringify({ type: "chat", text: "anyone there?" }));

    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({
      type: "chat-sent",
      text: "anyone there?",
    });
    expect(socket.readyState).toBe(WebSocket.OPEN);
  });

  it("signs the sender's current name — a rename shows on the next message", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId, "amber-otter");
    const second = await joinRoom(roomId, "bold-lynx");

    await nextMessage<PeerJoinedMessage>(first.socket);

    first.socket.send(
      JSON.stringify({ type: "rename", displayName: "swift-heron" }),
    );
    await nextFrameOf(first.socket, "peer-renamed");
    await nextFrameOf(second.socket, "peer-renamed");

    first.socket.send(
      JSON.stringify({ type: "chat", text: "renamed and talking" }),
    );

    const told = await nextFrameOf(second.socket, "chat-sent");

    expect(told).toMatchObject({
      peerId: first.welcome.you.id,
      displayName: "swift-heron",
      text: "renamed and talking",
    });
  });

  it("carries the server's visitor stamp, not the sender's say-so", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);

    const visitor = await joinRoom(roomId, "amber-otter");
    const account = await joinRoom(roomId, "quiet-falcon", {
      cookie: sessionCookie,
    });

    await nextMessage<PeerJoinedMessage>(visitor.socket);

    // One message at a time, so arrival order is never a coin flip.
    visitor.socket.send(
      JSON.stringify({ type: "chat", text: "from a visitor" }),
    );

    const visitorEcho = await nextFrameOf(visitor.socket, "chat-sent");
    const seenByAccount = await nextFrameOf(account.socket, "chat-sent");

    expect(visitorEcho).toEqual(seenByAccount);
    expect(seenByAccount).toMatchObject({
      peerId: visitor.welcome.you.id,
      displayName: "amber-otter",
      isVisitor: true,
      text: "from a visitor",
    });

    account.socket.send(
      JSON.stringify({ type: "chat", text: "from the account" }),
    );

    const seenByVisitor = await nextFrameOf(visitor.socket, "chat-sent");

    expect(seenByVisitor).toMatchObject({
      peerId: account.welcome.you.id,
      displayName: "Root",
      isVisitor: false,
      text: "from the account",
    });
  });

  it("refuses an oversized message as malformed — invalid-message, then close", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);
    const closeCode = nextClose(socket);

    socket.send(
      JSON.stringify({ type: "chat", text: "a".repeat(MAX_CHAT_LENGTH + 1) }),
    );

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "invalid-message" });
    expect(await closeCode).toBe(1008);
  });

  it("refuses a chat before any join", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const socket = connect(roomId);
    const closeCode = nextClose(socket);

    await opened(socket);
    socket.send(JSON.stringify({ type: "chat", text: "too eager" }));

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "invalid-message" });
    expect(await closeCode).toBe(1008);
  });

  it("rides the same limiter — a flood of valid chat is rate-limited", async () => {
    // Frozen clock: the 10 s window never slides, so the count alone decides.
    const app = await startServer({ now: () => 1_000 });
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);
    const closeCode = nextClose(socket);

    const frames: ServerFrame[] = [];
    socket.on("message", (data: Buffer) => {
      frames.push(JSON.parse(data.toString()));
    });

    for (let i = 0; i < RATE_LIMIT_MAX_MESSAGES; i++) {
      socket.send(JSON.stringify({ type: "chat", text: `line ${i}` }));
    }

    socket.send(JSON.stringify({ type: "chat", text: "one-too-many" }));

    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(frames.filter((f) => f.type === "chat-sent")).toHaveLength(
      RATE_LIMIT_MAX_MESSAGES,
    );
    expect(frames.at(-1)).toEqual({ type: "error", code: "rate-limited" });
    expect(await closeCode).toBe(1008);
  });

  it("refuses a chat from a seat that is already gone — invalid-state", async () => {
    const app = await startServer({ graceMs: 60_000 });
    const roomId = await createRoom(app);
    const { socket, welcome } = await joinRoom(roomId);
    const closeCode = nextClose(socket);

    // A leave receipt tears the seat down at once, while the dying
    // page's socket can still have a frame in flight.
    const receipt = await app.inject({
      method: "POST",
      url: `/api/rooms/${roomId}/leave`,
      payload: { resumeToken: welcome.resumeToken },
    });

    expect(receipt.statusCode).toBe(204);

    socket.send(JSON.stringify({ type: "chat", text: "too late" }));

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "invalid-state" });
    expect(await closeCode).toBe(1008);
  });
});
