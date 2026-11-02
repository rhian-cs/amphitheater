// AL3 smoke client: drives the real daemon binary over the real wire.
//
// Why hand-rolled instead of Node's WebSocket: the daemon's security
// model requires a browser-style Origin header, and undici's
// WebSocket (the browser API shape) refuses to send one. This script
// IS the browser stand-in, so it owns the handshake: Origin +
// subprotocol, then masked text frames (the only framing it needs).
//
// Usage: node layer/dev-client.mjs <port> [origin]

import net from "node:net";

const port = Number(process.argv[2] ?? 58823);
const origin = process.argv[3] ?? "https://amphi.example";
const SUBPROTOCOL = "amphitheater-audio-v1";

const received = [];

let socket;
let buffer = Buffer.alloc(0);
let didSelect = false;
let isClosed = false;

const finish = (ok, why) => {
  console.log(ok ? `smoke OK (${why})` : `smoke FAILED (${why})`);
  for (const message of received) console.log(" ", JSON.stringify(message));
  process.exit(ok ? 0 : 1);
};

const guard = setTimeout(() => finish(false, "timeout"), 5000);

/* Client frames must be masked; server frames never are. ---------- */

function sendText(text) {
  const payload = Buffer.from(text, "utf8");
  const mask = crypto.getRandomValues(new Uint8Array(4));
  const header = Buffer.alloc(2);
  header.writeUInt8(0x81, 0); // FIN + text
  header.writeUInt8(0x80 | payload.length, 1); // mask + len (msgs < 126)

  const masked = Buffer.from(payload);
  for (let i = 0; i < masked.length; i++) {
    masked[i] ^= mask[i % 4];
  }

  socket.write(Buffer.concat([header, Buffer.from(mask), masked]));
}

/* Server frames: unmasked, with full RFC 6455 length framing
 * (real source lists exceed 125 bytes → extended lengths). */

function onServerData(chunk) {
  buffer = Buffer.concat([buffer, chunk]);

  while (buffer.length >= 2) {
    const opcode = buffer[0] & 0x0f;
    let length = buffer[1] & 0x7f;
    let headerBytes = 2;

    if (length === 126) {
      if (buffer.length < 4) return;
      length = buffer.readUInt16BE(2);
      headerBytes = 4;
    } else if (length === 127) {
      if (buffer.length < 10) return;
      const big = buffer.readBigUInt64BE(2);
      if (big > 16n * 1024n * 1024n) throw new Error("frame too large");
      length = Number(big);
      headerBytes = 10;
    }

    if (buffer.length < headerBytes + length) return;

    const payload = buffer.subarray(headerBytes, headerBytes + length);
    buffer = buffer.subarray(headerBytes + length);

    if (opcode === 0x8) {
      clearTimeout(guard);
      isClosed = true;
      socket.end();
      finish(received.some((m) => m.type === "welcome"), "closed cleanly");
      return;
    }
    if (opcode !== 0x1) continue; // ping/pong/binary: ignore for the smoke

    const message = JSON.parse(payload.toString("utf8"));
    received.push(message);

    // A daemon with a different protocol number names it and closes
    // (the one-version rule) — report that instead of a generic fail.
    if (message.type === "unsupported-protocol") {
      clearTimeout(guard);
      isClosed = true;
      socket.end();
      finish(
        false,
        `daemon speaks protocol v${message.protocol}, this tool speaks v1`,
      );
      return;
    }

    // The dance runs once: the initial push answers, then one
    // refresh round-trip, then stop and close.
    if (message.type === "sources" && !didSelect) {
      didSelect = true;
      sendText(JSON.stringify({ type: "select", mode: "all" }));
      sendText(JSON.stringify({ type: "refresh" }));

      setTimeout(() => {
        sendText(JSON.stringify({ type: "select", mode: "none" }));
        // Close frame: FIN + opcode 8, masked, empty payload.
        socket.write(Buffer.from([0x88, 0x80, 0, 0, 0, 0]));
      }, 300);
    }
  }
}

/* The handshake ------------------------------------------------------ */

const key = crypto.getRandomValues(new Uint8Array(16));
const handshake = [
  "GET / HTTP/1.1",
  "Host: 127.0.0.1",
  "Upgrade: websocket",
  "Connection: Upgrade",
  `Sec-WebSocket-Key: ${Buffer.from(key).toString("base64")}`,
  "Sec-WebSocket-Version: 13",
  `Sec-WebSocket-Protocol: ${SUBPROTOCOL}`,
  `Origin: ${origin}`,
  "",
  "",
].join("\r\n");

socket = net.connect(port, "127.0.0.1", () => socket.write(handshake));

let sawHandshake = false;
socket.on("data", (chunk) => {
  if (sawHandshake) return onServerData(chunk);

  const text = chunk.toString("latin1");
  const split = text.indexOf("\r\n\r\n");
  if (split === -1) return;

  const response = text.slice(0, split);
  sawHandshake = true;

  if (!response.includes("101")) {
    clearTimeout(guard);
    finish(false, `handshake refused: ${response.split("\r\n")[0]}`);
    return;
  }
  if (!response.includes(`sec-websocket-protocol: ${SUBPROTOCOL}`)) {
    clearTimeout(guard);
    finish(false, "subprotocol not echoed");
    return;
  }

  // Anything after the handshake is the first WS frame.
  const rest = chunk.subarray(Buffer.byteLength(text.slice(0, split)) + 4);
  sendText(JSON.stringify({ type: "hello", origin, client: "smoke" }));
  if (rest.length) onServerData(rest);
});

socket.on("error", (err) => {
  if (isClosed) return; // post-close teardown noise
  clearTimeout(guard);
  finish(false, `socket error: ${err.message}`);
});
