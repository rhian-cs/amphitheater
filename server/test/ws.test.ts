import {
  PROTOCOL_VERSION,
  type ErrorMessage,
  type PeerJoinedMessage,
  type PeerLeftMessage,
  type PeerRenamedMessage,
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

function closed(socket: WebSocket): Promise<void> {
  return new Promise((resolve) => {
    if (socket.readyState === WebSocket.CLOSED) return resolve();

    socket.once("close", () => resolve());
    socket.close();
  });
}

async function joinRoom(
  roomId: string,
  displayName = "quiet-falcon",
  token?: string,
): Promise<{ socket: WebSocket; welcome: WelcomeMessage }> {
  const socket = connect(roomId);

  await opened(socket);
  socket.send(
    JSON.stringify({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      displayName,
      ...(token !== undefined ? { token } : {}),
    }),
  );

  return { socket, welcome: await nextMessage<WelcomeMessage>(socket) };
}

/** The admin's bearer token — the same 7-day credential the desktop
 * vault holds; ws joins carry it to become account joins (audit L3). */
async function adminToken(app: FastifyInstance): Promise<string> {
  const signIn = await app.inject({
    method: "POST",
    url: "/api/auth/sign-in/username",
    // The desktop shell's origin — the set-auth-token hand-off is
    // gated to it (audit M2).
    headers: { origin: "app://shell" },
    payload: { username: "root", password: BOOTSTRAP_PASSWORD },
  });
  const token = signIn.headers["set-auth-token"];

  if (typeof token !== "string" || token === "") {
    throw new Error("sign-in did not hand out a bearer token");
  }

  return token;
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
      { id: first.welcome.you.id, displayName: "amber-otter", isVisitor: true, connected: true },
    ]);

    const announced = await nextMessage<PeerJoinedMessage>(first.socket);

    expect(announced.type).toBe("peer-joined");
    expect(announced.peer.id).toBe(second.welcome.you.id);
    expect(announced.peer.displayName).toBe("bold-lynx");
    expect(announced.peer.isVisitor).toBe(true);
  });

  it("announces a peer leaving when its socket closes", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId);
    const second = await joinRoom(roomId);

    await closed(first.socket);

    const announced = await nextMessage<PeerLeftMessage>(second.socket);

    expect(announced.type).toBe("peer-left");
    expect(announced.peerId).toBe(first.welcome.you.id);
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
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId);
    const second = await joinRoom(roomId);

    const before = await app.inject({
      method: "GET",
      url: `/api/rooms/${roomId}`,
    });

    expect(before.json().peerCount).toBe(2);

    await closed(first.socket);
    await nextMessage<PeerLeftMessage>(second.socket); // server processed the leave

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

  it("admits the desktop shell origin (app://shell) despite having no http host", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const socket = connect(roomId, { origin: "app://shell" });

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
      { id: first.welcome.you.id, displayName: "swift-heron", isVisitor: true, connected: true },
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

    for (let i = 0; i < 20; i++) {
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

    expect(frames.filter((f) => f.type === "peer-renamed")).toHaveLength(20);
    expect(frames.at(-1)).toEqual({
      type: "error",
      code: "rate-limited",
    });
    expect(await closeCode).toBe(1008);
  });
});

describe("identity: visitor badge + account joins (L3)", () => {
  it("stamps a token join with the account name — whatever it asked to be called", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const token = await adminToken(app);

    // The client asks to be called "quiet-falcon"; the server's
    // answer is the account's wire name ("Root" — bootstrapAdmin
    // signs up with name "Root", username "root").
    const { welcome } = await joinRoom(roomId, "quiet-falcon", token);

    expect(welcome.you.displayName).toBe("Root");
    expect(welcome.you.isVisitor).toBe(false);
  });

  it("announces the account join unbadged; visitors wear the tag", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const token = await adminToken(app);

    const visitor = await joinRoom(roomId, "amber-otter");
    const account = await joinRoom(roomId, "quiet-falcon", token);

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
      { id: visitor.welcome.you.id, displayName: "amber-otter", isVisitor: true, connected: true },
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

  it("joins as a visitor when the token no longer resolves", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);

    // A stale sign-in must degrade to a visitor join, not a rejection:
    // the room is a capability, the token is only an upgrade offer.
    const { welcome } = await joinRoom(roomId, "amber-otter", "stale-token");

    expect(welcome.you.displayName).toBe("amber-otter");
    expect(welcome.you.isVisitor).toBe(true);
  });

  it("refuses a rename from an account join — the stamped name stands", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const token = await adminToken(app);

    const { socket } = await joinRoom(roomId, "quiet-falcon", token);
    const closeCode = nextClose(socket);

    socket.send(JSON.stringify({ type: "rename", displayName: "spoofed" }));

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "invalid-state" });
    expect(await closeCode).toBe(1008);
  });

  it("rejects a second frame while the join is still resolving", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const token = await adminToken(app);
    const socket = connect(roomId);

    await opened(socket);

    // Two frames before any welcome: the token join resolves through
    // the real DB (a genuine async gap), and the early frame must not
    // be treated as a second join attempt.
    const closeCode = nextClose(socket);

    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "quiet-falcon",
        token,
      }),
    );
    socket.send(
      JSON.stringify({ type: "rename", displayName: "swift-heron" }),
    );

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "invalid-message" });
    expect(await closeCode).toBe(1008);
  });
});
