/**
 * The Audio Layer connection (Task 12 AL2): the browser-side half of
 * the loopback tray daemon, surfaced as an AppAudioBridge — the same
 * contract the Electron shell's preload bridge implements, so
 * useAppAudioChoice and the feeder work unchanged in a plain browser.
 *
 * This module is the state machine and nothing else: the wire lives
 * in layerSocket.ts (events in, messages out), the picker's data in
 * layerAppFeed.ts. Failure policy mirrors the shell bridge: PCM
 * frames flow only while a share is tapping, and any transport
 * problem degrades to "no layer here" — never a broken share.
 */

import type {
  AppAudioBridge,
  AudioTap,
  DesktopAudioFrame,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";
import {
  LAYER_BUSY_MESSAGE,
  LAYER_DEFAULT_PORT,
  LAYER_NOT_ALLOWED_MESSAGE,
  protocolVerdict,
} from "@amphi/shared/layer";
import { createAppFeed } from "./layerAppFeed";
import {
  openLayerSocket,
  type LayerSocket,
  type LayerSocketEvent,
} from "./layerSocket";
import {
  probeLayer,
  probeTimeoutMs,
  queryLayerPermission,
  type LayerPermission,
  type LayerProbeResult,
} from "./probe";

export type LayerConnectionState =
  | "idle"
  | "probing"
  | "connecting"
  | "connected"
  | "absent"
  | "denied"
  /** The daemon's origin-gate refusal — this site isn't on the
   *  allowlist; the tray's Add site… is the way in, retry after. */
  | "not-allowed"
  /** The daemon's single-client refusal — another tab holds the
   *  slot; retry is the way out once that tab lets go. */
  | "busy"
  /** The one version number (protocol), by direction. */
  | "daemon-outdated"
  | "client-outdated"
  | "failed";

export type LayerConnection = {
  readonly state: LayerConnectionState;
  /** The bridge once welcomed; null in every other state. */
  readonly bridge: AppAudioBridge | null;
  /** The full connect flow; resolves when the state settles. */
  connect(): Promise<void>;
  /** Intentional teardown (unmount); a drop later reads "failed". */
  close(): void;
  onState(cb: (state: LayerConnectionState) => void): () => void;
  /** The permission source this connection was built with — the
   *  room's connect policy asks the same source the flow uses. */
  permission(): Promise<LayerPermission>;
};

export type LayerConnectionDeps = {
  port?: number;
  /** What hello reports as the page's origin. */
  origin?: string;
  clientVersion?: string;
  webSocket?: typeof WebSocket;
  /** The health probe; gets the permission state so the timeout
   *  can wait out a pending local-network-access prompt. */
  probe?: (permission: LayerPermission) => Promise<LayerProbeResult>;
  /** Permission source; defaults to the real query. Asked up front,
   *  and again after an absent probe — a prompt denied mid-flight
   *  must not read as "no daemon". */
  permission?: () => Promise<LayerPermission>;
  connectTimeoutMs?: number;
  log?: (...args: unknown[]) => void;
};

export function createLayerConnection(
  deps: LayerConnectionDeps = {},
): LayerConnection {
  const {
    port = LAYER_DEFAULT_PORT,
    origin = typeof location === "undefined" ? "unknown" : location.origin,
    clientVersion = "web",
    webSocket,
    probe = (permission) =>
      probeLayer({ port, timeoutMs: probeTimeoutMs(permission) }),
    permission: permissionSource = queryLayerPermission,
    connectTimeoutMs = 4000,
    log = (...args: unknown[]) => console.info("[layer]", ...args),
  } = deps;

  let state: LayerConnectionState = "idle";
  let bridge: AppAudioBridge | null = null;
  let socket: LayerSocket | null = null;
  let connecting: Promise<void> = Promise.resolve();

  const stateSubs = new Set<(state: LayerConnectionState) => void>();
  const feed = createAppFeed();
  // The daemon's selection is the union of every open tap (v7); the
  // socket may be null between sessions — a send then is a no-op,
  // and the next welcome's first open re-selects.
  const taps = createTapRouter((selection) =>
    socket?.send({ type: "select", mode: selection.mode, ids: selection.ids }),
  );

  const setState = (next: LayerConnectionState): void => {
    if (state === next) return;

    state = next;
    log("state:", next);
    stateSubs.forEach((cb) => cb(next));
  };

  /* Socket events → state ----------------------------------------- */

  const onSocketEvent = (event: LayerSocketEvent): void => {
    switch (event.type) {
      case "welcomed":
        bridge = makeBridge();
        log(`welcomed by daemon ${event.daemon}`);
        setState("connected");
        return;

      case "protocol-mismatch": {
        socket = null;
        // daemon-old → "update the layer"; client-old → the page
        // itself is stale (a tab from before a deploy).
        setState(
          protocolVerdict(event.daemonProtocol) === "daemon-old"
            ? "daemon-outdated"
            : "client-outdated",
        );
        return;
      }

      case "sources":
        feed.publish(event.sources);
        return;

      case "frame":
        // Frames-only-while-tapping, per tap (the shell bridge's old
        // policy, now per stream): the daemon enforces it too, the
        // client doesn't trust that.
        taps.deliver(event.frame);
        return;

      case "daemon-error": {
        // Both structured refusals (busy, not-allowed) are terminal:
        // the daemon says why and closes — close our side silently
        // so the drop that follows reads as the refusal's aftermath,
        // not a failure. Everything else is logged, never fatal.
        const refusal =
          event.message === LAYER_BUSY_MESSAGE
            ? "busy"
            : event.message === LAYER_NOT_ALLOWED_MESSAGE
              ? "not-allowed"
              : null;

        if (refusal) {
          socket?.close();
          socket = null;
          teardownSession();
          setState(refusal);
          return;
        }

        log("daemon error:", event.message);
        return;
      }

      case "dropped":
        socket = null;
        teardownSession();
        setState("failed");
        return;
    }
  };

  /** Everything a session held, released on drop or close. The
   *  taps die with the socket — their feeders' close() later is a
   *  no-op, and the daemon's CaptureGuard untaps regardless. */
  const teardownSession = (): void => {
    bridge = null;
    taps.clear();
    feed.settle();
  };

  /* The connect flow ----------------------------------------------- */

  const connect = async (): Promise<void> => {
    // One flow at a time; a settled connect is a no-op.
    if (state === "probing" || state === "connecting") return connecting;
    if (state === "connected") return;

    connecting = connectFlow();
    return connecting;
  };

  const connectFlow = async (): Promise<void> => {
    setState("probing");

    const permissionState = await permissionSource();
    if (permissionState === "denied") return setState("denied");

    const probeResult = await probe(permissionState);

    if (probeResult.status === "absent") {
      // A prompt denied mid-probe fails the fetch exactly like a
      // dead port — ask the permission again to tell them apart.
      if ((await permissionSource()) === "denied") {
        return setState("denied");
      }

      return setState("absent");
    }

    setState("connecting");

    socket = openLayerSocket({
      port,
      origin,
      clientVersion,
      webSocket: webSocket ?? WebSocket,
      connectTimeoutMs,
      log,
      onEvent: onSocketEvent,
    });
    await socket.settled;
  };

  const close = (): void => {
    socket?.close(); // silent by design — no "dropped" follows
    socket = null;
    teardownSession();
    setState("idle");
  };

  /* The bridge surface ---------------------------------------------- */

  const makeBridge = (): AppAudioBridge => ({
    getAudioApps: async () => feed.current(),

    refreshAudioApps: () => {
      const refreshing = feed.nextRefresh();
      socket?.send({ type: "refresh" });
      return refreshing;
    },

    onAudioApps: (cb) => feed.subscribe(cb),

    openAudioTap: (selection) => taps.open(selection),
  });

  return {
    get state() {
      return state;
    },
    get bridge() {
      return bridge;
    },
    connect,
    close,
    onState(cb) {
      stateSubs.add(cb);
      return () => {
        stateSubs.delete(cb);
      };
    },
    permission: permissionSource,
  };
}

/** The tap router (v7): one claim + one sink per open tap, and the
 *  daemon selecting their union. Three rules, the whole policy: a
 *  frame reaches a tap only if the tap claims its source AND has a
 *  handler; every open/close re-selects the union (an UNCHANGED
 *  union is not re-sent — the engines reconcile incrementally, and
 *  stream A's taps must never be touched because B came or went);
 *  the last tap closing selects none. Unclaimed frames — a stale
 *  union racing a close — are dropped. */
function createTapRouter(send: (selection: DesktopAudioSelection) => void) {
  type Tap = {
    selection: DesktopAudioSelection;
    handler: ((frame: DesktopAudioFrame) => void) | null;
    open: boolean;
  };

  const open = new Set<Tap>();
  let lastSent: string | null = null;

  const claims = (tap: Tap, sourceId: string): boolean =>
    tap.selection.mode === "all" ||
    (tap.selection.mode === "ids" &&
      (tap.selection.ids ?? []).includes(sourceId));

  const sync = (): void => {
    const next = unionOf(open);
    const key = JSON.stringify(next);

    if (key === lastSent) return;

    lastSent = key;
    send(next);
  };

  return {
    open(selection: DesktopAudioSelection): AudioTap {
      const tap: Tap = { selection, handler: null, open: true };

      open.add(tap);
      sync();

      return {
        setHandler(cb) {
          if (tap.open) tap.handler = cb;
        },
        close() {
          if (!open.delete(tap)) return;

          tap.open = false;
          tap.handler = null;
          sync();
        },
      };
    },
    deliver(frame: DesktopAudioFrame): void {
      for (const tap of open) {
        if (tap.handler && claims(tap, frame.sourceId)) tap.handler(frame);
      }
    },
    /** The session is gone: nothing to send, nothing to deliver. */
    clear(): void {
      for (const tap of open) tap.open = false;

      open.clear();
      lastSent = null;
    },
  };
}

/** The union every open tap wants: "all" if any tap does, else the
 *  deduplicated ids in open order, else none. */
function unionOf(
  taps: Iterable<{ selection: DesktopAudioSelection }>,
): DesktopAudioSelection {
  const ids = new Set<string>();

  for (const tap of taps) {
    if (tap.selection.mode === "all") return { mode: "all" };

    for (const id of tap.selection.ids ?? []) ids.add(id);
  }

  return ids.size > 0 ? { mode: "ids", ids: [...ids] } : { mode: "none" };
}
