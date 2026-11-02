/**
 * The Audio Layer's wire half (Task 12 AL2): one WebSocket against
 * the daemon, protocol v1. Owns socket mechanics — hello on open,
 * the welcome timeout, text/binary parsing, the protocol check — and
 * translates everything into LayerSocketEvents for the connection
 * (layerBridge.ts) to act on. close() is intentional and silent; a
 * drop always reports. Malformed frames are logged and dropped, never
 * thrown: a bad frame must not cost the session.
 */

import type { DesktopAudioFrame } from "@amphi/shared/desktop";
import {
  LAYER_PROTOCOL_VERSION,
  decodeLayerFrame,
  layerSubprotocol,
  layerWsUrl,
  parseLayerDaemonMessage,
  type LayerClientMessage,
  type LayerSource,
} from "@amphi/shared/layer";

export type LayerSocketEvent =
  | { type: "welcomed"; daemon: string }
  /** The daemon's protocol number came back with the disagreement —
   *  the connection turns it into daemon-old/client-old states. */
  | { type: "protocol-mismatch"; daemonProtocol: number }
  | { type: "sources"; sources: LayerSource[] }
  | { type: "frame"; frame: DesktopAudioFrame }
  | { type: "daemon-error"; message: string }
  /** The wire vanished without close() — after welcome it reads
   *  "failed" in the connection; before, the same. */
  | { type: "dropped" };

export type LayerSocket = {
  send(message: LayerClientMessage): void;
  /** Intentional teardown — silent, no "dropped" follows. */
  close(): void;
  /** Resolves when the attempt settles: welcome, mismatch, or drop. */
  readonly settled: Promise<void>;
};

export type LayerSocketOptions = {
  port: number;
  /** What hello reports as the page's origin. */
  origin: string;
  clientVersion: string;
  webSocket: typeof WebSocket;
  /** How long the socket may stay un-opened: the pairing window —
   * the daemon holds the handshake while a human reads the Allow /
   * Deny dialog, so this is minutes, not seconds. */
  pairingTimeoutMs: number;
  /** A daemon that never welcomes in this long (after open) is as
   * good as down. */
  connectTimeoutMs: number;
  log: (...args: unknown[]) => void;
  onEvent: (event: LayerSocketEvent) => void;
};

export function openLayerSocket(options: LayerSocketOptions): LayerSocket {
  const {
    port,
    origin,
    clientVersion,
    webSocket,
    pairingTimeoutMs,
    connectTimeoutMs,
    log,
    onEvent,
  } = options;

  const ws = new webSocket(layerWsUrl(port), layerSubprotocol());
  // Binary PCM arrives as ArrayBuffers, not Blobs.
  ws.binaryType = "arraybuffer";

  let isSettled = false;
  let resolveSettled: () => void = () => {};
  const settled = new Promise<void>((resolve) => {
    resolveSettled = resolve;
  });

  let welcomeTimer: ReturnType<typeof setTimeout> | null = null;

  const armWelcomeTimer = (timeoutMs: number, what: string): void => {
    clearWelcomeTimer();
    welcomeTimer = setTimeout(() => {
      log(what);
      ws.close();
    }, timeoutMs);
  };

  const clearWelcomeTimer = (): void => {
    if (welcomeTimer !== null) {
      clearTimeout(welcomeTimer);
      welcomeTimer = null;
    }
  };

  const settle = (): void => {
    if (isSettled) return;
    isSettled = true;
    resolveSettled();
  };

  const detach = (): void => {
    clearWelcomeTimer();
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
  };

  ws.onopen = () => {
    // Open: the pairing window is over (allow or pre-allowed) — a
    // daemon that now fails to welcome quickly is actually down.
    armWelcomeTimer(connectTimeoutMs, "welcome timeout");
    send({ type: "hello", origin, client: clientVersion });
  };

  ws.onmessage = (event) => {
    onFrame(event.data);
  };

  ws.onclose = () => {
    clearWelcomeTimer();
    onEvent({ type: "dropped" });
    settle();
  };

  // Phase 1 — the pairing window: the handshake may be held for a
  // human's Allow/Deny for the whole timeout; cancel is the user's
  // exit (close() tears this down silently).
  armWelcomeTimer(pairingTimeoutMs, "pairing window elapsed");

  function send(message: LayerClientMessage): void {
    if (ws.readyState !== webSocket.OPEN) return;
    ws.send(JSON.stringify(message));
  }

  const onFrame = (data: unknown): void => {
    if (typeof data === "string") {
      onText(data);
      return;
    }

    if (data instanceof ArrayBuffer) {
      onBinary(data);
      return;
    }

    log("dropping unexpected frame type");
  };

  const onText = (text: string): void => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      log("dropping unparseable text frame");
      return;
    }

    const message = parseLayerDaemonMessage(parsed);
    if (message === null) {
      log("dropping unknown message", parsed);
      return;
    }

    switch (message.type) {
      case "welcome":
        onWelcome(message.daemon, message.protocol);
        return;
      case "unsupported-protocol":
        onUnsupported(message.protocol);
        return;
      case "sources":
        onEvent({ type: "sources", sources: message.sources });
        return;
      case "error":
        onEvent({ type: "daemon-error", message: message.message });
        return;
    }
  };

  const onWelcome = (daemon: string, protocol: number): void => {
    clearWelcomeTimer();

    if (protocol !== LAYER_PROTOCOL_VERSION) {
      log(
        `protocol mismatch: daemon ${protocol}, page ${LAYER_PROTOCOL_VERSION}`,
      );
      detach();
      ws.close();
      onEvent({ type: "protocol-mismatch", daemonProtocol: protocol });
      settle();
      return;
    }

    onEvent({ type: "welcomed", daemon });
    settle();
  };

  /** The daemon's structured refusal — it names its number, then
   *  closes; we report and follow. */
  const onUnsupported = (protocol: number): void => {
    clearWelcomeTimer();
    log(`daemon speaks protocol v${protocol}, page v${LAYER_PROTOCOL_VERSION}`);
    detach();
    ws.close();
    onEvent({ type: "protocol-mismatch", daemonProtocol: protocol });
    settle();
  };

  const onBinary = (buffer: ArrayBuffer): void => {
    const frame = decodeLayerFrame(buffer);
    if (frame === null) {
      log("dropping malformed binary frame");
      return;
    }

    onEvent({ type: "frame", frame });
  };

  return {
    send,
    close: () => {
      detach();
      ws.close();
      settle();
    },
    settled,
  };
}
