/**
 * The Amphitheater Audio Layer protocol (Task 12, AL series): the
 * wire contract between the browser client and the loopback tray
 * daemon. One WebSocket, subprotocol-versioned; text frames are JSON
 * control messages, binary frames are PCM. It deliberately mirrors
 * the app-audio types (`@amphi/shared/appaudio`) — zero new
 * concepts, the client maps messages onto AppAudioBridge one-to-one.
 *
 * Constants are the single source of truth for both sides (the Rust
 * daemon in `layer/` compiles against the same numbers via golden
 * fixtures — AL3).
 */

// The frame IS a DesktopAudioFrame on the wire — same package,
// same shape, one import keeps them from drifting.
import type { DesktopAudioFrame } from "./appaudio.js";

/** Bumped on any breaking wire change; the welcome carries it. */
export const LAYER_PROTOCOL_VERSION = 1;

/**
 * The WS subprotocol is derived from the protocol number — the one
 * version this system has. A daemon with a different number still
 * completes the upgrade and names its number in an
 * `unsupported-protocol` frame, so the client can tell which side
 * is old (see protocolVerdict).
 */
export function layerSubprotocol(version: number = LAYER_PROTOCOL_VERSION): string {
  return `amphitheater-audio-v${version}`;
}

/** Which side of a protocol disagreement is stale — the number the
 *  daemon reports against the number this page speaks. */
export type ProtocolVerdict = "ok" | "daemon-old" | "client-old";

export function protocolVerdict(
  daemonProtocol: number,
  mine: number = LAYER_PROTOCOL_VERSION,
): ProtocolVerdict {
  if (daemonProtocol === mine) return "ok";
  return daemonProtocol < mine ? "daemon-old" : "client-old";
}

/**
 * The daemon's fixed loopback port (AL0: drawn from /dev/urandom,
 * verified unregistered — deliberately not a human-picked number).
 * `AMPHI_LAYER_PORT` overrides it in the daemon for tests.
 */
export const LAYER_DEFAULT_PORT = 58823;

/** What /health must report as `name` — the port's proof of tenant. */
export const LAYER_DAEMON_NAME = "amphitheater-audio-layer";

/** The daemon's single-client refusal, matched verbatim so the
 *  client can say "another tab" instead of a generic failure.
 *  Mirror of `LAYER_BUSY_MESSAGE` in `layer/core/src/protocol.rs`
 *  (pinned in the protocol golden fixture) — changing it is a wire
 *  change: bump the protocol number on both sides. */
export const LAYER_BUSY_MESSAGE = "layer busy: another client is connected";

/** The not-allowlisted refusal, matched verbatim so the client can
 *  say "add this site in the tray" instead of a generic failure.
 *  Mirror of `LAYER_NOT_ALLOWED_MESSAGE` in
 *  `layer/core/src/protocol.rs` (pinned in the protocol golden
 *  fixture) — changing it is a wire change: bump the protocol
 *  number on both sides. */
export const LAYER_NOT_ALLOWED_MESSAGE = "origin not allowed";

/** The URL the page navigates to when no Audio Layer answers the
 *  probe, so the OS starts whichever daemon registered the scheme
 *  (BL2). Mirror of `LAYER_LAUNCH_URL` in
 *  `layer/core/src/protocol.rs` (pinned in the protocol golden
 *  fixture on both sides). Inert by ruling: no origin, no action —
 *  the daemon matches it by strict equality and parses nothing. */
export const LAYER_LAUNCH_URL = "amphitheater://audio-layer";

/** The health probe URL (fetch, `targetAddressSpace: "loopback"`). */
export function layerHealthUrl(port: number = LAYER_DEFAULT_PORT): string {
  return `http://127.0.0.1:${port}/health`;
}

/** The session URL (loopback IP literal — the mixed-content exempt form). */
export function layerWsUrl(port: number = LAYER_DEFAULT_PORT): string {
  return `ws://127.0.0.1:${port}`;
}

/** One capturable audio source, daemon-reported. `id` is a PID on
 *  Windows, a PipeWire node id on Linux — always stringified. */
export interface LayerSource {
  id: string;
  name: string;
  /** Owning process id, 0 when the daemon could not tell. */
  pid: number;
}

/** The selection modes, mirroring DesktopAudioSelection. */
type SelectionMode = "none" | "all" | "ids";

/* Client → daemon (text frames) ----------------------------------- */

export type LayerClientMessage =
  | { type: "hello"; origin: string; client: string }
  | {
      type: "select";
      mode: SelectionMode;
      ids?: string[];
    }
  | { type: "refresh" };

/* Daemon → client (text frames) ----------------------------------- */

export type LayerDaemonMessage =
  | { type: "welcome"; daemon: string; protocol: number }
  /** Instead of a welcome when the numbers disagree: this names the
   *  daemon's number so the client can tell which side is stale. */
  | { type: "unsupported-protocol"; protocol: number }
  | { type: "sources"; sources: LayerSource[] }
  | { type: "error"; message: string };

/** The /health response body (JSON, CORS-readable). */
export interface LayerHealth {
  name: string;
  version: string;
  protocol: number;
}

/* Parsers ---------------------------------------------------------- */
/* Unknown extra fields are ignored (forward compatibility); wrong
 * shapes are rejected, never coerced — a malformed frame is dropped
 * by the receiver, not half-applied. Each message owns a parser; the
 * exported functions are dumb dispatchers over `type`. */

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** undefined = field absent (fine); null = present but wrong shape. */
function asIdList(value: unknown): string[] | undefined | null {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return null;
  return value.every((id) => typeof id === "string")
    ? (value as string[])
    : null;
}

function asSource(value: unknown): LayerSource | null {
  const record = asRecord(value);
  if (!record) return null;

  const id = asString(record.id);
  const name = asString(record.name);
  const pid = record.pid;
  if (id === null || name === null) return null;
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid < 0) return null;

  return { id, name, pid };
}

/* Each parser receives a record whose `type` field already matched. */

function parseHello(
  record: Record<string, unknown>,
): LayerClientMessage | null {
  const origin = asString(record.origin);
  const client = asString(record.client);

  return origin !== null && client !== null
    ? { type: "hello", origin, client }
    : null;
}

function parseSelect(
  record: Record<string, unknown>,
): LayerClientMessage | null {
  const mode = record.mode;
  if (mode !== "none" && mode !== "all" && mode !== "ids") return null;

  const ids = asIdList(record.ids);
  return ids === null ? null : { type: "select", mode, ids };
}

function parseWelcome(
  record: Record<string, unknown>,
): LayerDaemonMessage | null {
  const daemon = asString(record.daemon);
  const protocol = record.protocol;
  const isProtocol = typeof protocol === "number" && Number.isInteger(protocol);

  return daemon !== null && isProtocol
    ? { type: "welcome", daemon, protocol }
    : null;
}

function parseSources(
  record: Record<string, unknown>,
): LayerDaemonMessage | null {
  if (!Array.isArray(record.sources)) return null;

  const sources: LayerSource[] = [];
  for (const entry of record.sources) {
    const source = asSource(entry);
    if (source === null) return null;
    sources.push(source);
  }

  return { type: "sources", sources };
}

function parseUnsupportedProtocol(
  record: Record<string, unknown>,
): LayerDaemonMessage | null {
  const protocol = record.protocol;
  return typeof protocol === "number" && Number.isInteger(protocol)
    ? { type: "unsupported-protocol", protocol }
    : null;
}

function parseDaemonError(
  record: Record<string, unknown>,
): LayerDaemonMessage | null {
  const message = asString(record.message);

  return message !== null ? { type: "error", message } : null;
}

export function parseLayerClientMessage(
  data: unknown,
): LayerClientMessage | null {
  const record = asRecord(data);
  if (record === null) return null;

  switch (record.type) {
    case "hello":
      return parseHello(record);
    case "select":
      return parseSelect(record);
    case "refresh":
      return { type: "refresh" };
    default:
      return null;
  }
}

export function parseLayerDaemonMessage(
  data: unknown,
): LayerDaemonMessage | null {
  const record = asRecord(data);
  if (record === null) return null;

  switch (record.type) {
    case "welcome":
      return parseWelcome(record);
    case "sources":
      return parseSources(record);
    case "unsupported-protocol":
      return parseUnsupportedProtocol(record);
    case "error":
      return parseDaemonError(record);
    default:
      return null;
  }
}

/** Parses a /health body; null when another service owns the port. */
export function parseLayerHealth(data: unknown): LayerHealth | null {
  const record = asRecord(data);
  if (!record) return null;

  const name = asString(record.name);
  const version = asString(record.version);
  const protocol = record.protocol;
  if (
    name !== LAYER_DAEMON_NAME ||
    version === null ||
    typeof protocol !== "number" ||
    !Number.isInteger(protocol)
  )
    return null;

  return { name, version, protocol };
}

/* Binary PCM frames ------------------------------------------------- */
/*
 * [u32 channels][u32 sampleRate][u16 idLen][idLen bytes UTF-8 sourceId,
 * NUL-padded so the payload starts 4-ALIGNED in the absolute buffer]
 * [f32 LE interleaved samples…].
 * Little-endian throughout. The shape is DesktopAudioFrame on the
 * wire — the daemon allocates, the client decodes.
 */

/** The codec's sanity ceiling for channels; anything above is junk. */
const MAX_CHANNELS = 16;

/** Absolute byte offset of the PCM payload for an id of idLen bytes. */
function headerBytesFor(idLen: number): number {
  const idEnd = 10 + idLen;
  return idEnd + ((4 - (idEnd % 4)) % 4);
}

export function encodeLayerFrame(frame: DesktopAudioFrame): ArrayBuffer {
  const idBytes = new TextEncoder().encode(frame.sourceId);
  const headerBytes = headerBytesFor(idBytes.length);
  const buffer = new ArrayBuffer(headerBytes + frame.samples.length * 4);
  const view = new DataView(buffer);

  view.setUint32(0, frame.channels, true);
  view.setUint32(4, frame.sampleRate, true);
  view.setUint16(8, idBytes.length, true);
  new Uint8Array(buffer, 10, idBytes.length).set(idBytes);

  const samples = new Float32Array(buffer, headerBytes);
  samples.set(frame.samples);

  return buffer;
}

/** Decodes a binary frame; null when the buffer is malformed — the
 *  caller drops it, never throws. */
export function decodeLayerFrame(
  buffer: ArrayBuffer,
): DesktopAudioFrame | null {
  if (buffer.byteLength < 12) return null;

  const view = new DataView(buffer);
  const channels = view.getUint32(0, true);
  const sampleRate = view.getUint32(4, true);
  const idLen = view.getUint16(8, true);

  if (channels < 1 || channels > MAX_CHANNELS) return null;
  if (sampleRate < 1) return null;
  if (idLen === 0 || idLen > 256) return null;

  const headerBytes = headerBytesFor(idLen);
  const payloadBytes = buffer.byteLength - headerBytes;
  if (payloadBytes < 4 || payloadBytes % (4 * channels) !== 0) return null;

  const sourceId = new TextDecoder().decode(new Uint8Array(buffer, 10, idLen));
  if (!sourceId) return null;

  return {
    sourceId,
    samples: new Float32Array(buffer, headerBytes),
    channels,
    sampleRate,
  };
}
