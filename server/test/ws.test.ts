import {
  PROTOCOL_VERSION,
  type ErrorMessage,
  type PeerJoinedMessage,
  type PeerLeftMessage,
  type WelcomeMessage,
} from "@amphi/shared";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { buildApp, type AppOptions } from "../src/app.js";

/**
 * Real sockets against a listening server: light-my-request cannot
 * perform a ws upgrade, so these boot the app on an ephemeral port
 * instead of using app.inject().
 */

const apps: FastifyInstance[] = [];
const clients: WebSocket[] = [];
let baseUrl = "";

async function startServer(opts: AppOptions = {}): Promise<FastifyInstance> {
  const app = await buildApp(opts);

  await app.listen({ host: "127.0.0.1", port: 0 });
  const [address] = app.addresses();

  if (!address) throw new Error("server did not report a listen address");

  apps.push(app);
  baseUrl = `ws://127.0.0.1:${address.port}`;

  return app;
}

async function createRoom(app: FastifyInstance): Promise<string> {
  const response = await app.inject({ method: "POST", url: "/api/rooms" });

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
    socket.once("message", (data: Buffer) => resolve(JSON.parse(data.toString())));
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

async function joinRoom(roomId: string): Promise<{ socket: WebSocket; welcome: WelcomeMessage }> {
  const socket = connect(roomId);

  await opened(socket);
  socket.send(
    JSON.stringify({ type: "join", protocolVersion: PROTOCOL_VERSION }),
  );

  return { socket, welcome: await nextMessage<WelcomeMessage>(socket) };
}

type ServerFrame = WelcomeMessage | PeerJoinedMessage | PeerLeftMessage | ErrorMessage;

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
    expect(welcome.you).toMatch(/^[0-9a-f]{16}$/);
    expect(welcome.peers).toEqual([]);
  });

  it("tells newcomers who is here and tells everyone who arrives", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId);
    const second = await joinRoom(roomId);

    expect(second.welcome.peers).toEqual([{ id: first.welcome.you }]);

    const announced = await nextMessage<PeerJoinedMessage>(first.socket);

    expect(announced.type).toBe("peer-joined");
    expect(announced.peer.id).toBe(second.welcome.you);
  });

  it("announces a peer leaving when its socket closes", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const first = await joinRoom(roomId);
    const second = await joinRoom(roomId);

    await closed(first.socket);

    const announced = await nextMessage<PeerLeftMessage>(second.socket);

    expect(announced.type).toBe("peer-left");
    expect(announced.peerId).toBe(first.welcome.you);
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
      JSON.stringify({ type: "join", protocolVersion: PROTOCOL_VERSION + 1 }),
    );

    const error = await nextMessage<ErrorMessage>(socket);

    expect(error).toEqual({ type: "error", code: "protocol-mismatch" });
    expect(await closeCode).toBe(1008);
  });

  it("rejects a first frame that is not a valid join", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);

    for (const garbage of ["hello there", '{"type":"nope"}', '{"type":"join"}']) {
      const socket = connect(roomId);
      const closeCode = nextClose(socket);

      await opened(socket);
      socket.send(garbage);

      const error = await nextMessage<ErrorMessage>(socket);

      expect(error).toEqual({ type: "error", code: "invalid-message" });
      expect(await closeCode).toBe(1008);
    }
  });

  it("rejects any frame after join in v1", async () => {
    const app = await startServer();
    const roomId = await createRoom(app);
    const { socket } = await joinRoom(roomId);
    const closeCode = nextClose(socket);

    socket.send(
      JSON.stringify({ type: "join", protocolVersion: PROTOCOL_VERSION }),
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
      JSON.stringify({ type: "join", protocolVersion: PROTOCOL_VERSION }),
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

    const before = await app.inject({ method: "GET", url: `/api/rooms/${roomId}` });

    expect(before.json().peerCount).toBe(2);

    await closed(first.socket);
    await nextMessage<PeerLeftMessage>(second.socket); // server processed the leave

    const after = await app.inject({ method: "GET", url: `/api/rooms/${roomId}` });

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
      JSON.stringify({ type: "join", protocolVersion: PROTOCOL_VERSION }),
    );

    const welcome = await nextMessage<WelcomeMessage>(socket);

    expect(welcome.type).toBe("welcome");
    expect(welcome.peers).toEqual([]);
  });

  it("admits extra origins from the allowlist option", async () => {
    const app = await startServer({ allowedOrigins: ["http://desktop.local"] });
    const roomId = await createRoom(app);
    const socket = connect(roomId, { origin: "http://desktop.local" });

    await opened(socket);
    socket.send(
      JSON.stringify({ type: "join", protocolVersion: PROTOCOL_VERSION }),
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
