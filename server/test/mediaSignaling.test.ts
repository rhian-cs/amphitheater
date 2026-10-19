import { PROTOCOL_VERSION, type ServerMessage } from "@amphi/shared/protocol";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { bootstrapAdmin, buildTestApp } from "./helpers.js";

/**
 * Media signaling against a REAL mediasoup worker, at signaling
 * level: crafted-but-valid RTP/DTLS structs exercise the full
 * transport/produce/consume surface without any DTLS handshake or
 * browser. One app (one worker) per suite, one fresh room per test.
 *
 * mediasoup 3.28 realities baked into the fixtures: createWorker is
 * async, and crafted codecs need explicit payloadTypes.
 */

const DTLS_PARAMETERS = {
  role: "client",
  fingerprints: [
    {
      algorithm: "sha-256",
      value:
        "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99",
    },
  ],
};

/** Minimal single-codec RTP parameters mediasoup's ortc accepts. */
function rtpParameters(
  payloadType: number,
  mimeType: string,
  clockRate: number,
): object {
  return {
    codecs: [
      {
        mimeType,
        payloadType,
        clockRate,
        ...(mimeType.startsWith("audio") ? { channels: 2 } : {}),
        parameters: {},
        rtcpFeedback: [],
      },
    ],
    headerExtensions: [],
    encodings: [{ ssrc: 1_000_000 + payloadType }],
    rtcp: { cname: "signaling-test", reducedSize: true },
  };
}

const OPUS = () => rtpParameters(111, "audio/opus", 48_000);
const VP8 = () => rtpParameters(96, "video/VP8", 90_000);

const apps: FastifyInstance[] = [];
const clients: WebSocket[] = [];
let baseUrl = "";
let sessionCookie = "";
let app: FastifyInstance;

beforeAll(async () => {
  // ROOM3: grace shrunk so the sharer-left teardown lands inside the
  // test — the frames still arrive, just after the grace window.
  const built = await buildTestApp({ graceMs: 50 });

  app = built.app;
  sessionCookie = await bootstrapAdmin(app);
  await app.listen({ host: "127.0.0.1", port: 0 });
  const [address] = app.addresses();

  if (!address) throw new Error("server did not report a listen address");

  apps.push(app);
  baseUrl = `ws://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await Promise.allSettled(clients.splice(0).map(closed));
  await Promise.allSettled(apps.splice(0).map((a) => a.close()));
});

// Per-test socket hygiene: closed sockets, but the app (and its
// worker) survive the whole suite.
afterEach(async () => {
  await Promise.allSettled(clients.splice(0).map(closed));
});

async function createRoom(): Promise<string> {
  const response = await app.inject({
    method: "POST",
    url: "/api/rooms",
    headers: { cookie: sessionCookie },
  });

  return response.json().id;
}

function connect(roomId: string): WebSocket {
  const origin = `http://${baseUrl.slice("ws://".length)}`;
  const socket = new WebSocket(`${baseUrl}/api/rooms/${roomId}/ws`, {
    headers: { origin },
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

function closed(socket: WebSocket): Promise<void> {
  return new Promise((resolve) => {
    if (socket.readyState === WebSocket.CLOSED) return resolve();

    socket.once("close", () => resolve());
    // ROOM4b: deliberate leave = 1000, like a browser's close().
    socket.close(1000);
  });
}

/**
 * Per-socket frame reader with a queue: waiters ask by type and get
 * frames in arrival order regardless of which type lands first
 * (teardown frames arrive in bursts).
 */
function frameReader(socket: WebSocket) {
  const queue: ServerMessage[] = [];
  const waiters: {
    type: ServerMessage["type"];
    resolve: (frame: ServerMessage) => void;
  }[] = [];

  socket.on("message", (data: Buffer) => {
    const frame = JSON.parse(data.toString()) as ServerMessage;
    const index = waiters.findIndex((waiter) => waiter.type === frame.type);

    if (index >= 0) {
      waiters.splice(index, 1)[0]!.resolve(frame);
    } else {
      queue.push(frame);
    }
  });

  return function next<T extends ServerMessage["type"]>(
    type: T,
    timeoutMs = 5_000,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    const queued = queue.findIndex((frame) => frame.type === type);

    if (queued >= 0) {
      return Promise.resolve(
        queue.splice(queued, 1)[0] as Extract<ServerMessage, { type: T }>,
      );
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`timed out waiting for "${type}"`)),
        timeoutMs,
      );

      waiters.push({
        type,
        resolve: (frame) => {
          clearTimeout(timer);
          resolve(frame as Extract<ServerMessage, { type: T }>);
        },
      });
    });
  };
}

async function joinRoom(roomId: string, displayName: string) {
  const socket = connect(roomId);

  await opened(socket);
  socket.send(
    JSON.stringify({
      type: "join",
      protocolVersion: PROTOCOL_VERSION,
      displayName,
    }),
  );

  const next = frameReader(socket);
  const welcome = await next("welcome");

  return { socket, next, welcome };
}

function send(socket: WebSocket, message: object): void {
  socket.send(JSON.stringify(message));
}

/** Sharer setup: send transport connected, both kinds produced. */
async function startSharing(
  socket: WebSocket,
  next: Awaited<ReturnType<typeof frameReader>>,
) {
  send(socket, { type: "create-transport", direction: "send" });
  const created = await next("transport-created");

  send(socket, {
    type: "connect-transport",
    transportId: created.transportId,
    dtlsParameters: DTLS_PARAMETERS,
  });
  await next("transport-connected");

  send(socket, {
    type: "produce",
    transportId: created.transportId,
    kind: "audio",
    rtpParameters: OPUS(),
  });
  const audio = await next("produced");

  send(socket, {
    type: "produce",
    transportId: created.transportId,
    kind: "video",
    rtpParameters: VP8(),
    targetFps: 60,
  });
  const video = await next("produced");

  return { transportId: created.transportId, audio, video };
}

/** Viewer setup: caps loaded, recv transport connected. */
async function prepareViewer(
  socket: WebSocket,
  next: Awaited<ReturnType<typeof frameReader>>,
) {
  send(socket, { type: "get-router-capabilities" });
  const caps = await next("router-capabilities");

  send(socket, { type: "create-transport", direction: "recv" });
  const created = await next("transport-created");

  send(socket, {
    type: "connect-transport",
    transportId: created.transportId,
    dtlsParameters: DTLS_PARAMETERS,
  });
  await next("transport-connected");

  return {
    rtpCapabilities: caps.rtpCapabilities,
    transportId: created.transportId,
  };
}

describe("media signaling (4a)", () => {
  it("hands out router capabilities (and a producers-empty welcome)", async () => {
    const roomId = await createRoom();
    const { socket, next, welcome } = await joinRoom(roomId, "quiet-falcon");

    expect(welcome.producers).toEqual([]);

    send(socket, { type: "get-router-capabilities" });
    const caps = await next("router-capabilities");
    const codecs = (caps.rtpCapabilities as { codecs: unknown[] }).codecs;

    expect(Array.isArray(codecs)).toBe(true);
    expect(codecs.length).toBeGreaterThanOrEqual(2); // opus + vp8
  });

  it("runs the full share flow: transports, produce, catch-up, consume", async () => {
    const roomId = await createRoom();
    const sharer = await joinRoom(roomId, "bold-otter");
    const share = await startSharing(sharer.socket, sharer.next);

    // Late join: welcome carries the live shares.
    const viewer = await joinRoom(roomId, "quiet-falcon");
    const kinds = viewer.welcome.producers.map((p) => p.kind).sort();

    expect(kinds).toEqual(["audio", "video"]);
    expect(
      viewer.welcome.producers.every((p) => p.peerId === sharer.welcome.you.id),
    ).toBe(true);

    // The sharer's declared fps target survives into the snapshot
    // (video carries it; audio declared none).
    const snapshotVideo = viewer.welcome.producers.find(
      (p) => p.kind === "video",
    );
    expect(snapshotVideo?.targetFps).toBe(60);

    const recv = await prepareViewer(viewer.socket, viewer.next);

    for (const producer of viewer.welcome.producers) {
      send(viewer.socket, {
        type: "consume",
        transportId: recv.transportId,
        producerId: producer.producerId,
        rtpCapabilities: recv.rtpCapabilities,
      });
      const consumed = await viewer.next("consumed");

      expect(consumed.producerId).toBe(producer.producerId);
      expect(consumed.kind).toBe(producer.kind);
      expect(
        typeof (consumed.rtpParameters as { codecs?: unknown }).codecs,
      ).toBe("object");
    }

    expect(share.audio.producerId).not.toBe(share.video.producerId);
  });

  it("fans new-producer out to peers already in the room", async () => {
    const roomId = await createRoom();
    const viewer = await joinRoom(roomId, "quiet-falcon");
    const sharer = await joinRoom(roomId, "bold-otter");

    await startSharing(sharer.socket, sharer.next);

    // Audio produces first (no target declared); the video fan-out
    // carries the declaration verbatim.
    const announcedAudio = await viewer.next("new-producer");
    expect(announcedAudio.kind).toBe("audio");
    expect(announcedAudio).not.toHaveProperty("targetFps");

    const announcedVideo = await viewer.next("new-producer");
    expect(announcedVideo.peerId).toBe(sharer.welcome.you.id);
    expect(announcedVideo.kind).toBe("video");
    expect(announcedVideo.targetFps).toBe(60);
  });

  it("stop-produce announces producer-closed and closes consumers", async () => {
    const roomId = await createRoom();
    const sharer = await joinRoom(roomId, "bold-otter");
    const share = await startSharing(sharer.socket, sharer.next);

    const viewer = await joinRoom(roomId, "quiet-falcon");
    const recv = await prepareViewer(viewer.socket, viewer.next);

    const video = viewer.welcome.producers.find((p) => p.kind === "video");
    expect(video).toBeDefined();

    send(viewer.socket, {
      type: "consume",
      transportId: recv.transportId,
      producerId: video!.producerId,
      rtpCapabilities: recv.rtpCapabilities,
    });
    const consumed = await viewer.next("consumed");

    send(sharer.socket, {
      type: "stop-produce",
      producerId: share.video.producerId,
    });

    expect((await viewer.next("producer-closed")).producerId).toBe(
      share.video.producerId,
    );
    expect((await viewer.next("consumer-closed")).consumerId).toBe(
      consumed.consumerId,
    );
  });

  it("a fully stopped share frees the send transport for the next one", async () => {
    const roomId = await createRoom();
    const sharer = await joinRoom(roomId, "bold-otter");
    const share = await startSharing(sharer.socket, sharer.next);

    send(sharer.socket, {
      type: "stop-produce",
      producerId: share.audio.producerId,
    });
    send(sharer.socket, {
      type: "stop-produce",
      producerId: share.video.producerId,
    });
    await sharer.next("producer-closed");
    await sharer.next("producer-closed");

    // The repro: share → stop → share again used to die right here
    // with already-shared.
    const reshare = await startSharing(sharer.socket, sharer.next);

    expect(reshare.transportId).not.toBe(share.transportId);
  });

  it("a partial stop keeps the transport while the share is live", async () => {
    const roomId = await createRoom();
    const sharer = await joinRoom(roomId, "bold-otter");
    const share = await startSharing(sharer.socket, sharer.next);

    send(sharer.socket, {
      type: "stop-produce",
      producerId: share.audio.producerId,
    });
    await sharer.next("producer-closed");

    send(sharer.socket, { type: "create-transport", direction: "send" });
    const error = await sharer.next("error");

    expect(error.code).toBe("already-shared");
  });

  it("a sharer leaving tears down producers and consumers", async () => {
    const roomId = await createRoom();
    const sharer = await joinRoom(roomId, "bold-otter");
    await startSharing(sharer.socket, sharer.next);

    const viewer = await joinRoom(roomId, "quiet-falcon");
    const recv = await prepareViewer(viewer.socket, viewer.next);

    const audio = viewer.welcome.producers.find((p) => p.kind === "audio");
    send(viewer.socket, {
      type: "consume",
      transportId: recv.transportId,
      producerId: audio!.producerId,
      rtpCapabilities: recv.rtpCapabilities,
    });
    await viewer.next("consumed");

    sharer.socket.terminate(); // ROOM4b: 1006 — a drop, not a leave

    await viewer.next("producer-closed");
    await viewer.next("consumer-closed");
    expect((await viewer.next("peer-left")).peerId).toBe(sharer.welcome.you.id);
  });

  it("rejects a second send transport while the share is live", async () => {
    const roomId = await createRoom();
    const { socket, next } = await joinRoom(roomId, "bold-otter");

    await startSharing(socket, next);

    send(socket, { type: "create-transport", direction: "send" });
    const error = await next("error");

    expect(error.code).toBe("already-shared");
  });

  it("replaces an abandoned send transport (nothing ever produced)", async () => {
    const roomId = await createRoom();
    const { socket, next } = await joinRoom(roomId, "bold-otter");

    send(socket, { type: "create-transport", direction: "send" });
    const first = await next("transport-created");

    // A pipeline that died before its first produce can never say
    // stop — the retry must get a fresh transport, not a refusal.
    send(socket, { type: "create-transport", direction: "send" });
    const second = await next("transport-created");

    expect(second.transportId).not.toBe(first.transportId);
  });

  it("replaces an abandoned recv transport (nothing ever consumed)", async () => {
    const roomId = await createRoom();
    const { socket, next } = await joinRoom(roomId, "quiet-falcon");

    const first = await prepareViewer(socket, next);

    send(socket, { type: "create-transport", direction: "recv" });
    const second = await next("transport-created");

    expect(second.transportId).not.toBe(first.transportId);
  });

  it("rejects a second recv transport while consumers ride it", async () => {
    const roomId = await createRoom();
    const sharer = await joinRoom(roomId, "bold-otter");
    const share = await startSharing(sharer.socket, sharer.next);

    const viewer = await joinRoom(roomId, "quiet-falcon");
    const recv = await prepareViewer(viewer.socket, viewer.next);

    send(viewer.socket, {
      type: "consume",
      transportId: recv.transportId,
      producerId: share.video.producerId,
      rtpCapabilities: recv.rtpCapabilities,
    });
    await viewer.next("consumed");

    send(viewer.socket, { type: "create-transport", direction: "recv" });
    const error = await viewer.next("error");

    expect(error.code).toBe("already-shared");
  });

  it("rejects produce on a recv transport with unknown-transport", async () => {
    const roomId = await createRoom();
    const { socket, next } = await joinRoom(roomId, "quiet-falcon");
    const recv = await prepareViewer(socket, next);

    send(socket, {
      type: "produce",
      transportId: recv.transportId,
      kind: "video",
      rtpParameters: VP8(),
    });
    const error = await next("error");

    expect(error.code).toBe("unknown-transport");
  });

  it("rejects consuming an unknown producer — including your own", async () => {
    const roomId = await createRoom();
    const sharer = await joinRoom(roomId, "bold-otter");
    const share = await startSharing(sharer.socket, sharer.next);
    const recv = await prepareViewer(sharer.socket, sharer.next);

    send(sharer.socket, {
      type: "consume",
      transportId: recv.transportId,
      producerId: "deadbeefdeadbeefdeadbeefdeadbeef",
      rtpCapabilities: recv.rtpCapabilities,
    });
    expect((await sharer.next("error")).code).toBe("unknown-producer");

    // Self-consume is not a thing: sharers preview locally.
    send(sharer.socket, {
      type: "consume",
      transportId: recv.transportId,
      producerId: share.video.producerId,
      rtpCapabilities: recv.rtpCapabilities,
    });
    expect((await sharer.next("error")).code).toBe("unknown-producer");
  });

  it("re-consuming a producer replaces instead of stacking (dedupe)", async () => {
    const roomId = await createRoom();
    const sharer = await joinRoom(roomId, "bold-otter");
    const share = await startSharing(sharer.socket, sharer.next);
    const viewer = await joinRoom(roomId, "quiet-falcon");
    const recv = await prepareViewer(viewer.socket, viewer.next);

    const subscribe = async (producerId: string) => {
      send(viewer.socket, {
        type: "consume",
        transportId: recv.transportId,
        producerId,
        rtpCapabilities: recv.rtpCapabilities,
      });

      return viewer.next("consumed");
    };

    // Replay attack shape: same producerId, three valid frames.
    const first = await subscribe(share.video.producerId);
    const second = await subscribe(share.video.producerId);
    const third = await subscribe(share.video.producerId);

    // Every reply is a healthy consumed with a FRESH id — the server
    // replaced, never stacked. (The unbounded-consumer bug this pins
    // out is server-internal; the mechanics are unit-tested in
    // consume.test.ts.)
    expect(second.consumerId).not.toBe(first.consumerId);
    expect(third.consumerId).not.toBe(second.consumerId);

    // The dedupe is scoped per producer: the audio subscription
    // still lands alongside the replaced video one.
    const audio = await subscribe(share.audio.producerId);

    expect(audio.consumerId).not.toBe(third.consumerId);
    expect(audio.kind).toBe("audio");

    // And the connection stayed healthy throughout — no error frame
    // queued behind the replays.
    send(viewer.socket, { type: "rename", displayName: "renamed-falcon" });
    expect((await viewer.next("peer-renamed")).displayName).toBe(
      "renamed-falcon",
    );
  });

  it("answers media-failed for garbage rtpParameters and keeps the connection", async () => {
    const roomId = await createRoom();
    const { socket, next } = await joinRoom(roomId, "bold-otter");

    send(socket, { type: "create-transport", direction: "send" });
    const created = await next("transport-created");

    send(socket, {
      type: "produce",
      transportId: created.transportId,
      kind: "video",
      rtpParameters: { junk: true },
    });
    expect((await next("error")).code).toBe("media-failed");

    // The socket survived: a subsequent request still answers.
    send(socket, { type: "get-router-capabilities" });
    await next("router-capabilities");
  });
});
