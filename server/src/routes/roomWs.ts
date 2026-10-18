import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import {
  PING_INTERVAL_MS,
  PONG_TIMEOUT_MS,
  SERVER_GRACE_MS,
} from "@amphi/shared/protocol";
import type { WebSocket } from "ws";
import { DESKTOP_ALLOWED_ORIGINS, DEV_ALLOWED_ORIGINS } from "../origins.js";
import type { Media } from "../media/index.js";
import { announceTeardown } from "../mediaSignaling/index.js";
import type { RoomRegistry } from "../rooms.js";
import {
  broadcastFrame,
  POLICY_CLOSE_CODE,
  RESTART_CLOSE_CODE,
  rejectConnection,
  sendFrame,
} from "../wire.js";
import {
  completeJoinHandshake,
  type ResolveJoinIdentity,
  type Session,
} from "./wsJoin.js";
import { createSlidingWindowLimiter, handleFrame } from "./wsFrames.js";

/**
 * The ws room core (tasks 2c/2d + task 11's survival machinery): one
 * endpoint, an origin gate, and the per-connection state machine —
 * unauthenticated until the join handshake completes, then frames.
 * The phases live next door: wsJoin.ts (the handshake, audit L3's
 * stamped identities, the resume road) and wsFrames.ts (post-join
 * frames + the rate limiter). Here: a dropped socket no longer ends
 * a peer — it enters a grace window and may be resumed; a silent
 * socket is found out by the heartbeat watchdog; shutdown closes
 * every room socket with a code clients can act on.
 */

/** How long a socket may sit connected without completing the join. */
const DEFAULT_JOIN_TIMEOUT_MS = 10_000;

export type WsOptions = {
  /** Extra origins allowed to open room sockets (AMPHI_ALLOWED_ORIGINS). */
  allowedOrigins?: readonly string[];
  /** Resolves join credentials to the account they belong to, or
   * null (audit L3) — session.ts builds the real one. */
  resolveJoinIdentity: ResolveJoinIdentity;
  /** Join-handshake timeout; tests shrink it. */
  joinTimeoutMs?: number;
  /** Grace window for a dropped peer (task 11); tests shrink it. */
  graceMs?: number;
  /** Heartbeat sweep cadence (task 11); tests shrink it. */
  heartbeatIntervalMs?: number;
  /** Silence that means half-open (task 11); tests shrink it. */
  pongTimeoutMs?: number;
  /** Injectable clock for rate-limit tests. */
  now?: () => number;
};

/** Per-connection policy + services, assembled by the route. */
type ConnectionGate = {
  origin: string | undefined;
  host: string | undefined;
  cookie: string | undefined;
  extraOrigins: readonly string[];
  resolveJoinIdentity: ResolveJoinIdentity;
  joinTimeoutMs: number;
  graceMs: number;
  heartbeatIntervalMs: number;
  pongTimeoutMs: number;
  now: () => number;
  log: FastifyBaseLogger;
};

/**
 * True iff the upgrade's Origin may open a room socket: same host under
 * either scheme (https behind Caddy, plain http in dev/containers), or
 * an explicit extra origin. Browsers always send Origin on ws upgrades,
 * so a missing header means a non-browser client we did not invite.
 */
export function isOriginAllowed(
  origin: string | undefined,
  host: string | undefined,
  extraOrigins: readonly string[],
): boolean {
  if (!origin || !host) return false;

  return (
    origin === `http://${host}` ||
    origin === `https://${host}` ||
    // The desktop shell joins rooms from app://shell — same standing
    // as the dev Vite origins (its Origin has no http host, so the
    // same-host checks can't cover it).
    DESKTOP_ALLOWED_ORIGINS.includes(
      origin as (typeof DESKTOP_ALLOWED_ORIGINS)[number],
    ) ||
    extraOrigins.includes(origin)
  );
}

/** Registers the ws room endpoint on the app. */
export function registerRoomWebSocket(
  app: FastifyInstance,
  rooms: RoomRegistry,
  media: Media,
  opts: WsOptions,
): void {
  const extraOrigins = [...DEV_ALLOWED_ORIGINS, ...(opts.allowedOrigins ?? [])];
  const joinTimeoutMs = opts.joinTimeoutMs ?? DEFAULT_JOIN_TIMEOUT_MS;
  const graceMs = opts.graceMs ?? SERVER_GRACE_MS;
  const heartbeatIntervalMs = opts.heartbeatIntervalMs ?? PING_INTERVAL_MS;
  const pongTimeoutMs = opts.pongTimeoutMs ?? PONG_TIMEOUT_MS;
  const now = opts.now ?? Date.now;
  const resolveJoinIdentity = opts.resolveJoinIdentity;

  app.get(
    "/api/rooms/:id/ws",
    { websocket: true },
    (socket, request) => {
      const { id } = request.params as { id: string };
      const { origin, host, cookie } = request.headers;

      handleConnection(socket, rooms, media, id, {
        origin,
        host,
        cookie: typeof cookie === "string" ? cookie : undefined,
        extraOrigins,
        resolveJoinIdentity,
        joinTimeoutMs,
        graceMs,
        heartbeatIntervalMs,
        pongTimeoutMs,
        now,
        log: app.log,
      });
    },
  );
}

/** One connection's life: gate, join, frames, teardown — in order. */
function handleConnection(
  socket: WebSocket,
  rooms: RoomRegistry,
  media: Media,
  roomId: string,
  gate: ConnectionGate,
): void {
  // Security gate first: cross-origin pages and origin-less scripts
  // get closed before any room state is touched. No error frame —
  // browsers can't read it cross-origin anyway, and the log has the why.
  if (!isOriginAllowed(gate.origin, gate.host, gate.extraOrigins)) {
    gate.log.info({ roomId, origin: gate.origin }, "ws rejected: bad origin");
    socket.close(POLICY_CLOSE_CODE);

    return;
  }

  // Malformed and unknown ids are both just "no such room" (REST parity).
  if (!rooms.get(roomId)) {
    rejectConnection(socket, "room-not-found");

    return;
  }

  gate.log.info({ roomId }, "ws connected");

  let session: Session | null = null;

  // The join resolves credentials (async) before the peer is
  // registered; frames arriving during that gap are protocol misuse —
  // a client always waits for `welcome` — and get the same rejection
  // a second join attempt always got.
  let isJoinInFlight = false;

  // Scoped to this connection — dies with the socket, like the limiter.
  const limiter = createSlidingWindowLimiter({ now: gate.now });

  // Squatting guard: no join within the window, no socket.
  const joinTimer = setTimeout(() => {
    gate.log.info({ roomId }, "ws closed: join timeout");
    socket.close(POLICY_CLOSE_CODE);
  }, gate.joinTimeoutMs);

  joinTimer.unref(); // a pending timeout must not hold the process open

  // Heartbeat watchdog (task 11): a joined peer proves liveness with
  // ANY inbound frame — a healthy client pings every PING_INTERVAL_MS,
  // so PONG_TIMEOUT_MS of total silence means the link is dead even
  // if TCP hasn't noticed (half-open). terminate() forces the close
  // event, and the close handler runs the same grace path a clean
  // close gets. Pre-join sockets are the join timer's problem.
  let lastFrameAt = gate.now();

  const watchdog = setInterval(() => {
    if (session === null) return;

    if (gate.now() - lastFrameAt < gate.pongTimeoutMs) return;

    gate.log.info(
      { roomId, peerId: session.peerId },
      "ws closed: heartbeat timeout (half-open)",
    );
    socket.terminate();
  }, gate.heartbeatIntervalMs);

  watchdog.unref();

  socket.on("message", (data: Buffer) => {
    lastFrameAt = gate.now();

    if (session !== null) {
      handleFrame({
        socket,
        rooms,
        media,
        roomId,
        session,
        limiter,
        log: gate.log,
        data,
      });

      return;
    }

    if (isJoinInFlight) {
      rejectConnection(socket, "invalid-message");

      return;
    }

    isJoinInFlight = true;

    void completeJoinHandshake({
      socket,
      rooms,
      media,
      roomId,
      cookie: gate.cookie,
      resolveJoinIdentity: gate.resolveJoinIdentity,
      log: gate.log,
      data,
    }).then((joined) => {
      isJoinInFlight = false;
      clearTimeout(joinTimer);
      session = joined;
    });
  });

  socket.on("close", (code: number) => {
    clearTimeout(joinTimer);
    clearInterval(watchdog);

    if (!session) return;

    const { peerId } = session;

    // ROOM4b — close-code honesty: the close code is the one honest
    // intent signal the wire carries. Browsers emit 1000/1001 only
    // for page-chosen closes (ws.close(), tab close, navigation) — a
    // deliberate leave: run the full cascade NOW, no ghost row for
    // the roster to mourn. Everything else — 1006 (transport died,
    // no close frame), this server's own watchdog terminate, the
    // restart sweep's 4001, the client's recovery 4002 — is a broken
    // or rotating link: grace, and the seat waits for a resume.
    if (code === 1000 || code === 1001) {
      // Stale-close guard (same discipline as markDisconnected's): a
      // resume already re-attached a NEW socket, or grace owns the
      // seat — this close must not tear down either.
      const peer = rooms.getPeer(roomId, peerId);

      if (!peer || peer.socket !== socket) return;

      removePeerAndAnnounce(rooms, media, roomId, peerId, gate.log);

      return;
    }

    // Task 11: a dropped socket no longer ends the peer — it enters
    // the grace window (roster entry flagged via peer-disconnected,
    // media untouched) hoping the client resumes with its token. Only
    // the grace expiry, or a server that no longer wants the room,
    // runs the full teardown. markDisconnected's socket argument is
    // the swap-race guard: a close arriving after a successful resume
    // must not null the NEW socket.
    if (!rooms.markDisconnected(roomId, peerId, socket)) return;

    broadcastFrame(rooms, roomId, {
      type: "peer-disconnected",
      peerId,
    });

    gate.log.info(
      { roomId, peerId },
      "peer disconnected — grace armed",
    );

    const graceTimer = setTimeout(() => {
      // Re-check what became of the seat: a resume re-attached a new
      // socket (leave it alone), an admin reap removed the room
      // (nothing to do). Still detached after the window → the peer
      // is gone for good, with today's full cascade.
      const peer = rooms.getPeer(roomId, peerId);

      if (!peer || peer.socket !== null) return;

      removePeerAndAnnounce(rooms, media, roomId, peerId, gate.log);
    }, gate.graceMs);

    graceTimer.unref();
  });
}

/** The full leave cascade — registry, media, announcements — shared
 * by the grace expiry, the deliberate-close branch, and the
 * leave-receipt route (ROOM4b). Idempotent per peer (removePeer
 * reports membership). */
export function removePeerAndAnnounce(
  rooms: RoomRegistry,
  media: Media,
  roomId: string,
  peerId: string,
  log: FastifyBaseLogger,
): void {
  const wasInRoom = rooms.removePeer(roomId, peerId);

  if (!wasInRoom) return;

  // Their shares die with them; viewers learn via producer/consumer
  // closed frames before the peer-left ever reached them.
  const teardown = media.removePeer(roomId, peerId);

  announceTeardown(rooms, roomId, teardown);

  broadcastFrame(rooms, roomId, { type: "peer-left", peerId }, peerId);

  log.info(
    { roomId, peerId, closedProducers: teardown.closedProducers.length },
    "peer left",
  );
}

/** Shutdown fan-out (task 11): close every live room socket with the
 * restart code — the error frame first, so clients know to reconnect
 * instead of treating this as a dead link. Grace-window peers have
 * nothing to close; their clients are already gone and will find the
 * new process when they retry. Runs from the app's onClose hook,
 * inside Docker's 10 s stop window with room to spare. */
export function closeAllRoomSockets(rooms: RoomRegistry): void {
  for (const { id: roomId } of rooms.listRooms()) {
    for (const peer of rooms.listPeers(roomId)) {
      if (!peer.socket) continue;

      sendFrame(peer.socket, { type: "error", code: "server-restarting" });
      peer.socket.close(RESTART_CLOSE_CODE);
    }
  }
}
