import type {
  ChatSentMessage,
  ClientMessage,
  MediaErrorCode,
  PeerId,
  PeerView,
  ProducerView,
  RoomErrorCode,
  ServerMessage,
  WelcomeMessage,
} from "@amphi/shared/protocol";
import { wsUrlFor } from "./instance";
import {
  CLIENT_GIVE_UP_MS,
  CLIENT_RETRY_CLOSE_CODE,
  PING_INTERVAL_MS,
  PONG_TIMEOUT_MS,
  PROTOCOL_VERSION,
  isMediaErrorCode,
  isValidChatText,
  parseServerMessage,
} from "@amphi/shared/protocol";

/**
 * Watch-side producer lifecycle, translated from server frames: a
 * share appearing, and the two flavors of it going away. Keep as one
 * event so consumers switch on it exactly once.
 */
export type ProducerEvent =
  | { type: "new"; producer: ProducerView }
  | { type: "closed"; producerId: string }
  | { type: "consumer-closed"; consumerId: string };

/** Events the room UI reacts to; the socket layer translates frames into these. */
export type RoomSocketHandlers = {
  /** `welcome` arrived: the join is complete. `welcome.you` is the
   * SERVER's view of this peer (audit L3) — stamped name included —
   * so that's what the UI shows, never the name it sent. */
  onJoined: (welcome: WelcomeMessage) => void;
  onPeerJoined: (peer: PeerView) => void;
  onPeerLeft: (peerId: PeerId) => void;
  /** A peer's socket dropped (grace window opened — ROOM3): the seat
   * stays; the row shows it. */
  onPeerDisconnected: (peerId: PeerId) => void;
  /** A grace-window peer re-attached (ROOM3): same seat, live again. */
  onPeerReconnected: (peerId: PeerId) => void;
  onPeerRenamed: (peerId: PeerId, displayName: string) => void;
  /** A chat message arrived (task 13) — the author's own echo too,
  * which is the only ack there is. Name, visitor flag and time are
  * the SERVER's stamps; the client adds nothing. */
  onChat: (message: ChatSentMessage) => void;
  onProducerEvent: (event: ProducerEvent) => void;
  /** Fatal error frames only — the media codes are request-scoped and never reach this. */
  onRejected: (code: Exclude<RoomErrorCode, MediaErrorCode>) => void;
  onClosed: () => void;
};

/** The media frames this client sends; mirror of the server's guard. */
export type MediaClientMessage = Extract<
  ClientMessage,
  | { type: "create-transport" }
  | { type: "connect-transport" }
  | { type: "produce" }
  | { type: "stop-produce" }
  | { type: "consume" }
  | { type: "stop-consume" }
  | { type: "get-router-capabilities" }
>;

/** The request/reply subset: replies carry no request id, so these are the ones a caller can await. */
export type MediaRequestMessage = Extract<
  MediaClientMessage,
  | { type: "create-transport" }
  | { type: "connect-transport" }
  | { type: "produce" }
  | { type: "consume" }
  | { type: "get-router-capabilities" }
>;

/** Why a media request failed: the server's error code, or the socket dying. */
export type MediaRequestReject = RoomErrorCode | "connection-lost";

/** Everything the UI ever needs to do with the socket: rename, hang up, media. */
export type RoomSocket = {
  rename: (displayName: string) => void;
  /** Sends a chat draft (task 13) — normalized and checked against
  * the shared text rule first; a draft that still fails (blank) is
  * dropped here rather than refused by the server, fatally. */
  chat: (text: string) => void;
  /** Sends a media request and resolves with its reply frame (rejects: MediaRequestReject). */
  mediaRequest: (message: MediaRequestMessage) => Promise<ServerMessage>;
  /** Fire-and-forget media frames (stop-produce/stop-consume have no reply). */
  mediaSend: (message: MediaClientMessage) => void;
  close: () => void;
  /** A deliberate leave (ROOM4b): receipts the seat via a keepalive
   * beacon — browsers do NOT guarantee ws close frames survive page
   * death — then closes 1000. For pagehide/window close. */
  leave: () => void;
};

/** The unload-safe goodbye: keepalive fetches are the ONE network
 * send the browser guarantees to flush during page teardown — the
 * server tears the named seat down on receipt, so no grace ghost
 * outlives a window the user closed. */
function sendLeaveReceipt(roomId: string, resumeToken: string | null): void {
  if (resumeToken === null) return;

  void fetch(`/api/rooms/${roomId}/leave`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ resumeToken }),
    keepalive: true,
  }).catch(() => {
    // A receipt that cannot be delivered changes nothing: the seat
    // rides out grace like any broken link.
  });
}

/**
 * A chat draft on its way to the wire (task 13). The shared text rule
 * refuses every control character but "\n" — and a refused frame is
 * FATAL: the server answers `invalid-message` and closes. So the
 * client never sends what the rule would refuse: CR and CRLF become
 * LF (the textarea's own line ending; a paste may carry others), a tab
 * becomes the space a reader sees anyway, the remaining invisible
 * characters are dropped, and the result is trimmed. After this, only
 * a blank draft (or one over the cap, which the composer's maxLength
 * prevents) still fails.
 */
export function normalizeChatText(draft: string): string {
  return draft
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    // The class mirrors isValidChatText's refusal exactly — every C0
    // control character but LF, plus DEL — so the client strips
    // precisely what the server would otherwise refuse, fatally.
    // oxlint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();
}

/** Which reply frame answers which request — the protocol's one-outstanding contract. */
const MEDIA_REPLY_TYPE: Record<
  MediaRequestMessage["type"],
  ServerMessage["type"]
> = {
  "create-transport": "transport-created",
  "connect-transport": "transport-connected",
  produce: "produced",
  consume: "consumed",
  "get-router-capabilities": "router-capabilities",
};

/** Per-socket options: the resume token rides the join frame (ROOM4),
 * and the heartbeat's timing/clock are injectable so tests never wait
 * out a real 10 s. */
export type ConnectOptions = {
  /** Seat-reclaim token from the last welcome — null on first join. */
  resumeToken?: string | null;
  ping?: HeartbeatOptions;
  /** Fired by the watchdog BEFORE closing a silent socket (ROOM4): a
   * half-open link may take TCP-timeout long to notice its own close,
   * and the retry loop must not wait for that opinion. */
  onUnresponsive?: () => void;
};

export type HeartbeatOptions = {
  intervalMs?: number;
  timeoutMs?: number;
  now?: () => number;
};

/**
 * Opens a room socket and walks the join handshake under the peer's
 * identity: an account joins under the server-stamped wire name
 * (resolved via the upgrade cookie — audit L3), a visitor under the
 * client-sent display name. The SocketCtor parameter exists
 * so tests can drive the state machine with a double — production
 * always gets the global WebSocket.
 *
 * Media frames share the socket (protocol v3): requests are awaited via
 * mediaRequest, and the four media error codes are request-scoped —
 * they reject the pending request without touching the connection,
 * which is exactly how the server means them.
 *
 * ROOM4: a `resumeToken` opts this join into reclaiming a grace-window
 * seat (same id/name/media — the server decides; a stale token simply
 * joins fresh), and once joined the client heartbeats — `ping` every
 * PING_INTERVAL_MS, any inbound frame stamping liveness, silence past
 * PONG_TIMEOUT_MS closing the socket (the retry loop takes it from
 * there; TCP's opinion of a half-open link is not waited for).
 */
/**
 * The room ws URL: same-origin (ws/wss mirrors the page; dev's Vite
 * proxies ws too).
 */
function roomSocketUrl(roomId: string): string {
  return wsUrlFor(`/api/rooms/${roomId}/ws`);
}

export type ReconnectSchedule = {
  /** Wait before attempt N after a drop — capped at the last entry.
   * Default [1 s, 2 s, 4 s, 8 s]. */
  backoffMs?: readonly number[];
  /** Total time from the first drop before the session gives up
   * (the banner counts this down). Default CLIENT_GIVE_UP_MS. */
  giveUpMs?: number;
  now?: () => number;
  /** Injectable scheduler (tests drive attempts without real waits);
   * returns a cancel. */
  delay?: (ms: number, run: () => void) => () => void;
};

export type ReconnectHandlers = RoomSocketHandlers & {
  /** A drop happened and the loop is taking over: the deadline is when
   * it will give up (the UI counts down to it). Fired once per outage;
   * cleared by the next welcome. */
  onReconnecting: (deadline: number) => void;
};

export function connectToRoom(
  roomId: string,
  displayName: string,
  handlers: RoomSocketHandlers,
  SocketCtor: typeof WebSocket = WebSocket,
  opts: ConnectOptions = {},
): RoomSocket {
  const socket = new SocketCtor(roomSocketUrl(roomId));
  const resumeToken = opts.resumeToken ?? null;

  socket.onopen = () => {
    socket.send(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName,
        ...(resumeToken !== null ? { resumeToken } : {}),
      }),
    );
  };

  // Heartbeat state (ROOM4): any inbound frame is life; the timers
  // only run between welcome and close — the server's pre-join frame
  // policy makes an early ping an invalid-state error, and after a
  // close there is nothing to keep alive.
  const ping = {
    intervalMs: PING_INTERVAL_MS,
    timeoutMs: PONG_TIMEOUT_MS,
    now: Date.now,
    ...opts.ping,
  };
  let lastInboundAt = ping.now();
  let heartbeat: { pinger: number; watchdog: number } | null = null;

  function startHeartbeat(): void {
    heartbeat = {
      pinger: setInterval(() => send({ type: "ping" }), ping.intervalMs),
      // Cadence is the ping interval: worst-case detection is
      // timeoutMs + one interval — symmetric with the server's
      // watchdog (ROOM3).
      watchdog: setInterval(() => {
        if (ping.now() - lastInboundAt > ping.timeoutMs) {
          // Tell the loop first — a half-open socket's own close event
          // can lag by minutes (TCP's timeout, not ours). The close
          // carries the retry code (ROOM4b) so the server reads link
          // trouble, never a deliberate leave — the seat must wait
          // for the resume this rotation is about to attempt.
          stopHeartbeat();
          opts.onUnresponsive?.();
          socket.close(CLIENT_RETRY_CLOSE_CODE);
        }
      }, ping.intervalMs),
    };
  }

  function stopHeartbeat(): void {
    if (!heartbeat) return;

    clearInterval(heartbeat.pinger);
    clearInterval(heartbeat.watchdog);
    heartbeat = null;
  }

  // At most one outstanding media request — the protocol promises the
  // next frame of the matching type answers it (no request ids).
  let pending: {
    expected: ServerMessage["type"];
    resolve: (message: ServerMessage) => void;
    reject: (reason: MediaRequestReject) => void;
  } | null = null;

  // Tail of the media request queue — send-and-await one at a time.
  let queueTail: Promise<void> = Promise.resolve();

  function failPending(reason: MediaRequestReject): void {
    if (!pending) return;

    const reject = pending.reject;
    pending = null;
    reject(reason);
  }

  socket.onmessage = (event: MessageEvent) => {
    // Liveness first (ROOM4): even an unparseable frame is proof the
    // connection breathes.
    lastInboundAt = ping.now();

    const message = parseServerMessage(String(event.data));

    // Unknown frames (a newer server's new message types) are ignored,
    // never fatal — this client just doesn't act on what it can't parse.
    if (!message) return;

    if (message.type === "error") {
      if (pending) {
        failPending(message.code);
      }

      // Media codes answer requests and are never fatal; everything
      // else is the server hanging up (a close follows) — surface it.
      if (!isMediaErrorCode(message.code)) {
        handlers.onRejected(message.code);
      }

      return;
    }

    if (pending && message.type === pending.expected) {
      const resolve = pending.resolve;
      pending = null;
      resolve(message);

      return;
    }

    switch (message.type) {
      case "welcome":
        startHeartbeat();
        handlers.onJoined(message);
        return;
      case "peer-joined":
        handlers.onPeerJoined(message.peer);
        return;
      case "peer-left":
        handlers.onPeerLeft(message.peerId);
        return;
      case "peer-disconnected":
        handlers.onPeerDisconnected(message.peerId);
        return;
      case "peer-reconnected":
        handlers.onPeerReconnected(message.peerId);
        return;
      case "peer-renamed":
        handlers.onPeerRenamed(message.peerId, message.displayName);
        return;
      case "chat-sent":
        handlers.onChat(message);
        return;
      case "pong":
        // The heartbeat's echo — liveness was stamped above.
        return;
      case "new-producer":
        // The view carries the whole frame — the share it belongs to
        // (v7) and the declared fps target, so a share arriving live
        // reads exactly like one from the welcome snapshot.
        handlers.onProducerEvent({
          type: "new",
          producer: {
            peerId: message.peerId,
            shareId: message.shareId,
            producerId: message.producerId,
            kind: message.kind,
            ...(message.targetFps !== undefined
              ? { targetFps: message.targetFps }
              : {}),
          },
        });
        return;
      case "producer-closed":
        handlers.onProducerEvent({
          type: "closed",
          producerId: message.producerId,
        });
        return;
      case "consumer-closed":
        handlers.onProducerEvent({
          type: "consumer-closed",
          consumerId: message.consumerId,
        });
        return;
      default:
        // Nothing else arrives unsolicited — media replies are matched
        // to pending requests above.
        return;
    }
  };

  socket.onclose = () => {
    stopHeartbeat();
    failPending("connection-lost");
    handlers.onClosed();
  };

  function send(message: ClientMessage): void {
    if (socket.readyState !== SocketCtor.OPEN) return;

    socket.send(JSON.stringify(message));
  }

  return {
    // Mid-handshake or after a hang-up, renames have nowhere to go; the
    // UI's rename affordance only exists while joined, so this is belt
    // and braces.
    rename: (newName: string) => {
      send({ type: "rename", displayName: newName });
    },

    // Task 13: the text rule is enforced HERE, right before the wire —
    // a frame the server refuses as malformed is fatal (close 1008),
    // so a pasted tab must never cost a seat. normalizeChatText makes
    // the draft legal; what still fails the rule is blank, dropped.
    chat: (text: string) => {
      const normalized = normalizeChatText(text);

      if (isValidChatText(normalized)) {
        send({ type: "chat", text: normalized });
      }
    },

    mediaRequest: (message) => {
      // FIFO queue: the protocol allows ONE outstanding media request
      // per connection (replies carry no request id), and sharing and
      // watching are independent callers on the same socket — the
      // queue is the contract's enforcement point, not UI discipline.
      const run = () =>
        new Promise<ServerMessage>((resolve, reject) => {
          if (socket.readyState !== SocketCtor.OPEN) {
            reject("connection-lost");

            return;
          }

          if (pending) {
            // Contract violation (one outstanding request) — a bug loud
            // enough to break the UI flow, so it surfaces as a thrown
            // Error, not a share-state code.
            reject(new Error("media request already in flight"));

            return;
          }

          pending = {
            expected: MEDIA_REPLY_TYPE[message.type],
            resolve,
            reject,
          };

          socket.send(JSON.stringify(message));
        });

      const result = queueTail.then(run, run);
      queueTail = result.then(
        () => {},
        () => {},
      );

      return result;
    },

    mediaSend: (message) => {
      send(message);
    },

    // A close from the app is deliberate by definition (page leave,
    // unmount, session teardown) — code 1000, so the server runs the
    // leave cascade instead of arming grace (ROOM4b).
    close: () => {
      stopHeartbeat();
      socket.close(1000);
    },

    leave: () => {
      sendLeaveReceipt(roomId, resumeToken);
      stopHeartbeat();
      socket.close(1000);
    },
  };
}

/** Default backoff: 1 s → 2 s → 4 s → 8 s, then 8 s forever. */
const DEFAULT_BACKOFF_MS: readonly number[] = [1_000, 2_000, 4_000, 8_000];

/**
 * The room session with survival (ROOM4): one `connectToRoom` at a
 * time, a retry loop underneath, and a deadline the UI counts down.
 *
 * A dropped socket — or the server's `server-restarting` goodbye —
 * freezes the joined state under `onReconnecting(deadline)` and
 * schedules the next attempt, each carrying the resume token from
 * the last welcome so a reclaimable seat is reclaimed (same
 * id/name/media; a stale token just joins fresh, server's call).
 * Attempts back off 1 s → 2 s → 4 s → 8 s (cap) until
 * CLIENT_GIVE_UP_MS after the FIRST drop — deliberately inside the
 * server's 75 s grace, so a client still trying always reclaims its
 * seat — then `onClosed` fires exactly once (give-up) and the loop
 * stops. Fatal error frames (the server said no — protocol mismatch,
 * room gone, rate limit…) stop the loop without retrying: reconnect
 * can't fix a verdict. The returned RoomSocket proxies to the current
 * attempt; its `close()` ends the whole session (page unmount).
 */
export function openRoomSession(
  roomId: string,
  displayName: string,
  handlers: ReconnectHandlers,
  SocketCtor: typeof WebSocket = WebSocket,
  schedule: ReconnectSchedule = {},
): RoomSocket {
  const backoff = schedule.backoffMs ?? DEFAULT_BACKOFF_MS;
  const giveUpMs = schedule.giveUpMs ?? CLIENT_GIVE_UP_MS;
  const now = schedule.now ?? Date.now;
  const delay =
    schedule.delay ??
    ((ms: number, run: () => void) => {
      const timer = setTimeout(run, ms);

      return () => clearTimeout(timer);
    });

  // Resume token from the most recent welcome — memory only, never
  // storage: a reload mints a fresh identity anyway.
  let resumeToken: string | null = null;
  // Drops since the last welcome — indexes the backoff table.
  let attempts = 0;
  // Null until the first drop; set to the give-up moment then.
  let deadline: number | null = null;
  // Once true: no more attempts, no more notifications (user closed,
  // fatal verdict, or gave up).
  let finished = false;
  // Monotonic attempt identity: a superseded attempt's late events
  // (the half-open socket finally noticing) must not derail the loop.
  let generation = 0;

  let attempt: RoomSocket | null = null;
  let cancelRetry: (() => void) | null = null;

  function stop(): void {
    finished = true;
    cancelRetry?.();
    cancelRetry = null;
    attempt?.close();
    attempt = null;
  }

  /** A drop on the CURRENT attempt: retire it, notify once, and
   * either schedule the next attempt or give up. */
  function drop(): void {
    if (finished) return;

    // Retire the dying attempt — its eventual close event lands on a
    // stale generation and is ignored. (The normal path IS the
    // socket's own onclose; a heartbeat-stale socket may take
    // TCP-timeout long to fire it, and the loop must not wait.)
    generation += 1;
    attempt = null;

    if (deadline === null) {
      deadline = now() + giveUpMs;
      handlers.onReconnecting(deadline);
    }

    if (now() >= deadline) {
      // Out of road: the ONE room-level close — the UI's applyGaveUp.
      finished = true;
      deadline = null;
      handlers.onClosed();

      return;
    }

    const waitMs = backoff[Math.min(attempts, backoff.length - 1)];
    attempts += 1;

    const run = generation;
    cancelRetry = delay(waitMs, () => {
      cancelRetry = null;
      if (finished || run !== generation) return;

      spawn();
    });
  }

  function spawn(): void {
    const gen = ++generation;

    attempt = connectToRoom(
      roomId,
      displayName,
      {
        onJoined: (welcome) => {
          if (finished || gen !== generation) return;

          // A welcome resets the outage: fresh deadline budget, fresh
          // backoff — and the LATEST token rides the next join.
          resumeToken = welcome.resumeToken ?? null;
          attempts = 0;
          deadline = null;
          handlers.onJoined(welcome);
        },
        onPeerJoined: (peer) => {
          if (gen === generation) handlers.onPeerJoined(peer);
        },
        onPeerLeft: (peerId) => {
          if (gen === generation) handlers.onPeerLeft(peerId);
        },
        onPeerDisconnected: (peerId) => {
          if (gen === generation) handlers.onPeerDisconnected(peerId);
        },
        onPeerReconnected: (peerId) => {
          if (gen === generation) handlers.onPeerReconnected(peerId);
        },
        onPeerRenamed: (peerId, displayName_) => {
          if (gen === generation) handlers.onPeerRenamed(peerId, displayName_);
        },
        onChat: (message) => {
          if (gen === generation) handlers.onChat(message);
        },
        onProducerEvent: (event) => {
          if (gen === generation) handlers.onProducerEvent(event);
        },
        onRejected: (code) => {
          if (finished || gen !== generation) return;

          if (code === "server-restarting") {
            // The shutdown sweep's goodbye (ROOM3): not a verdict, a
            // head start — the close is imminent and drop() treats it
            // like any other lost socket, with the deadline starting
            // now so the banner appears immediately.
            if (deadline === null) {
              deadline = now() + giveUpMs;
              handlers.onReconnecting(deadline);
            }

            return;
          }

          // A real verdict: reconnecting can't fix it.
          finished = true;
          deadline = null;
          handlers.onRejected(code);
        },
        onClosed: () => {
          if (gen === generation) drop();
        },
      },
      SocketCtor,
      {
        resumeToken,
        // The heartbeat's verdict on this attempt: the loop moves on
        // NOW — the socket's own close event (whenever TCP admits
        // defeat) is generation-stale by then and ignored in onClosed.
        onUnresponsive: () => {
          if (gen === generation) drop();
        },
      },
    );
  }

  spawn();

  return {
    rename: (newName) => attempt?.rename(newName),
    chat: (text) => attempt?.chat(text),
    mediaRequest: (message) =>
      attempt?.mediaRequest(message) ??
      Promise.reject("connection-lost" as MediaRequestReject),
    mediaSend: (message) => attempt?.mediaSend(message),
    close: stop,
    // The token here is the ROTATION-LATEST one — the only token the
    // server will still honor for this seat.
    leave: () => {
      sendLeaveReceipt(roomId, resumeToken);
      stop();
    },
  };
}
