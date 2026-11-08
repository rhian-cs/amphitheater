import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DesktopAudioApp } from "@amphi/shared/appaudio";
import {
  LAYER_BUSY_MESSAGE,
  LAYER_DEFAULT_PORT,
  LAYER_NOT_ALLOWED_MESSAGE,
  LAYER_PROTOCOL_VERSION,
  layerSubprotocol,
  encodeLayerFrame,
} from "@amphi/shared/layer";
import { FakeWebSocket } from "../testing/fakeWebSocket";
import { createLayerConnection, type LayerConnectionDeps } from "./layerBridge";
import type { LayerPermission } from "./probe";

beforeEach(() => {
  FakeWebSocket.instances.length = 0;
});

/** The daemon always probes healthy and the browser always grants. */
const daemonUp: LayerConnectionDeps = {
  webSocket: FakeWebSocket as unknown as typeof WebSocket,
  permission: async () => "granted",
  probe: async () => ({
    status: "ok",
    daemonVersion: "0.1.0",
    protocol: LAYER_PROTOCOL_VERSION,
  }),
  log: () => {},
};

/** Connect and welcome; the resolved promise means state settled. */
async function connectWelcomed(
  deps: LayerConnectionDeps = daemonUp,
): Promise<FakeWebSocket> {
  const connection = createLayerConnection(deps);
  const pending = connection.connect();

  const ws = await nextSocket();

  ws.open();
  ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });
  await pending;

  return ws;
}

/** Waits for the connection's attempt to create its socket. */
async function nextSocket(): Promise<FakeWebSocket> {
  return vi.waitFor(() => {
    const ws = FakeWebSocket.instances.at(-1);
    expect(ws).toBeDefined();
    return ws as FakeWebSocket;
  });
}

describe("layer connection flow", () => {
  it("handshakes on the fixed port and subprotocol", async () => {
    const ws = await connectWelcomed();

    expect(ws.url).toBe(`ws://127.0.0.1:${LAYER_DEFAULT_PORT}`);
    expect(ws.protocol).toBe(layerSubprotocol());
    expect(ws.binaryType).toBe("arraybuffer");
    expect(JSON.parse(ws.sent[0] ?? "")).toEqual({
      type: "hello",
      origin: "unknown", // node tests have no location
      client: "web",
    });
  });

  it("refuses to connect when loopback permission is denied", async () => {
    const connection = createLayerConnection({
      ...daemonUp,
      permission: async () => "denied",
    });

    await connection.connect();

    expect(connection.state).toBe("denied");
    expect(connection.bridge).toBeNull();
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("reads a silent port as absent", async () => {
    const connection = createLayerConnection({
      ...daemonUp,
      probe: async () => ({ status: "absent" }),
    });

    await connection.connect();

    expect(connection.state).toBe("absent");
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("reads a prompt denied mid-probe as denied, not absent", async () => {
    // First ask: prompt (the connect proceeds to the probe). The
    // user answers the browser's prompt with Deny — the probe fails
    // like a dead port, and the second ask tells the two apart.
    const answers: LayerPermission[] = ["prompt", "denied"];
    const connection = createLayerConnection({
      ...daemonUp,
      permission: async () => answers.shift() ?? "denied",
      probe: async () => ({ status: "absent" }),
    });

    await connection.connect();

    expect(connection.state).toBe("denied");
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("can't tell a declined prompt from silence where the permission is unqueryable", async () => {
    // Firefox 147–149 gate loopback with a prompt their Permissions
    // API can't see: a decline fails the probe exactly like a dead
    // port, and the re-query learns nothing. The state stays
    // absent — the UI's absent copy hedges for this browser class.
    const connection = createLayerConnection({
      ...daemonUp,
      permission: async () => "unsupported",
      probe: async () => ({ status: "absent" }),
    });

    await connection.connect();

    expect(connection.state).toBe("absent");
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("hands the probe the permission state — a pending prompt waits on the human", async () => {
    const seen: LayerPermission[] = [];
    const connection = createLayerConnection({
      ...daemonUp,
      permission: async () => "prompt",
      probe: async (permission) => {
        seen.push(permission);
        return {
          status: "ok",
          daemonVersion: "0.1.0",
          protocol: LAYER_PROTOCOL_VERSION,
        };
      },
    });

    const pending = connection.connect();
    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });
    await pending;

    expect(seen).toEqual(["prompt"]);
    expect(connection.state).toBe("connected");
  });

  it("reads an older daemon as daemon-outdated, no bridge", async () => {
    const connection = createLayerConnection(daemonUp);
    const pending = connection.connect();

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "unsupported-protocol", protocol: 0 });
    await pending;

    expect(connection.state).toBe("daemon-outdated");
    expect(connection.bridge).toBeNull();
    expect(ws.isClosed).toBe(true);
  });

  it("reads a newer daemon as client-outdated", async () => {
    const connection = createLayerConnection(daemonUp);
    const pending = connection.connect();

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "unsupported-protocol", protocol: 2 });
    await pending;

    expect(connection.state).toBe("client-outdated");
    expect(connection.bridge).toBeNull();
  });

  it("reads the single-client refusal as busy, not failed", async () => {
    const connection = createLayerConnection(daemonUp);
    const pending = connection.connect();

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "error", message: LAYER_BUSY_MESSAGE });
    await pending;

    expect(connection.state).toBe("busy");
    expect(connection.bridge).toBeNull();
    expect(ws.isClosed).toBe(true);
  });

  it("reads the origin-gate refusal as not-allowed, not failed", async () => {
    const connection = createLayerConnection(daemonUp);
    const pending = connection.connect();

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "error", message: LAYER_NOT_ALLOWED_MESSAGE });
    await pending;

    expect(connection.state).toBe("not-allowed");
    expect(connection.bridge).toBeNull();
    expect(ws.isClosed).toBe(true);
  });

  it("retries from not-allowed once the site is added in the tray", async () => {
    const connection = createLayerConnection(daemonUp);
    const refused = connection.connect();
    const loser = await nextSocket();
    loser.open();
    loser.receive({ type: "error", message: LAYER_NOT_ALLOWED_MESSAGE });
    await refused;

    const pending = connection.connect();
    const ws = await vi.waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(2);
      return FakeWebSocket.instances[1] as FakeWebSocket;
    });
    ws.open();
    ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });
    await pending;

    expect(connection.state).toBe("connected");
  });

  it("retries from busy — the refusal is not a dead end", async () => {
    const connection = createLayerConnection(daemonUp);
    const refused = connection.connect();
    const loser = await nextSocket();
    loser.open();
    loser.receive({ type: "error", message: LAYER_BUSY_MESSAGE });
    await refused;

    // The other tab let go: the retry is a fresh flow on a fresh socket.
    const pending = connection.connect();
    const ws = await vi.waitFor(() => {
      expect(FakeWebSocket.instances).toHaveLength(2);
      return FakeWebSocket.instances[1] as FakeWebSocket;
    });
    ws.open();
    ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });
    await pending;

    expect(connection.state).toBe("connected");
  });

  it("times out a daemon that never welcomes", async () => {
    vi.useFakeTimers();
    try {
      const connection = createLayerConnection({
        ...daemonUp,
        connectTimeoutMs: 5,
      });
      const pending = connection.connect();

      const ws = await nextSocket();
      ws.open();
      await vi.advanceTimersByTimeAsync(10);
      await pending;

      expect(connection.state).toBe("failed");
      expect(ws.isClosed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("times out a socket that never opens \u2014 the connect clock", async () => {
    vi.useFakeTimers();
    try {
      // No pairing hold exists anymore: an un-opened socket is a
      // refused or dead port, and the one clock backstops it.
      const connection = createLayerConnection({
        ...daemonUp,
        connectTimeoutMs: 5,
      });
      const pending = connection.connect();

      const ws = await nextSocket();
      await vi.advanceTimersByTimeAsync(10);
      await pending;

      expect(connection.state).toBe("failed");
      expect(ws.isClosed).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("close() during the pairing window returns to idle, silently", async () => {
    const connection = createLayerConnection(daemonUp);
    const pending = connection.connect();

    await nextSocket();
    connection.close();
    await pending;

    expect(connection.state).toBe("idle");
  });

  it("reads an unexpected drop after welcome as failed", async () => {
    const connection = createLayerConnection(daemonUp);
    const states: string[] = [];
    const off = connection.onState((s) => states.push(s));

    const pending = connection.connect();
    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });
    await pending;
    expect(connection.state).toBe("connected");

    // Not close() — the wire just vanished.
    ws.close();

    expect(states).toContain("failed");
    expect(connection.bridge).toBeNull();
    off();
  });

  it("close() is intentional and reads back as idle", async () => {
    const connection = createLayerConnection(daemonUp);
    const pending = connection.connect();
    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });
    await pending;

    connection.close();

    expect(connection.state).toBe("idle");
    expect(ws.isClosed).toBe(true);
  });
});

describe("the bridge surface", () => {
  async function connectBridge() {
    const connection = createLayerConnection(daemonUp);
    const pending = connection.connect();
    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });
    await pending;

    if (!connection.bridge) throw new Error("no bridge after welcome");
    return { connection, ws, bridge: connection.bridge };
  }

  it("groups daemon sources into per-pid apps and pushes updates", async () => {
    const { bridge } = await connectBridge();

    const seen: DesktopAudioApp[][] = [];
    bridge.onAudioApps((apps) => seen.push(apps));

    const ws = FakeWebSocket.instances.at(-1) as FakeWebSocket;
    ws.receive({
      type: "sources",
      sources: [
        { id: "70", name: "firefox", pid: 7 },
        { id: "71", name: "firefox", pid: 7 },
        { id: "90", name: "Discord", pid: 9 },
      ],
    });

    expect(await bridge.getAudioApps()).toEqual([
      { pid: 7, name: "firefox", sourceIds: ["70", "71"] },
      { pid: 9, name: "Discord", sourceIds: ["90"] },
    ]);
    expect(seen).toHaveLength(1);
  });

  it("resolves refreshAudioApps with the next sources push", async () => {
    const { bridge } = await connectBridge();
    const ws = FakeWebSocket.instances.at(-1) as FakeWebSocket;

    const refreshing = bridge.refreshAudioApps();
    expect(JSON.parse(ws.sent.at(-1) ?? "")).toEqual({ type: "refresh" });

    ws.receive({
      type: "sources",
      sources: [{ id: "5", name: "mpv", pid: 5 }],
    });

    await expect(refreshing).resolves.toEqual([
      { pid: 5, name: "mpv", sourceIds: ["5"] },
    ]);
  });

  it("maps selection starts and stops onto select messages", async () => {
    const { bridge } = await connectBridge();
    const ws = FakeWebSocket.instances.at(-1) as FakeWebSocket;

    bridge.startShareAudio({ mode: "ids", ids: ["5", "9"] });
    expect(JSON.parse(ws.sent.at(-1) ?? "")).toEqual({
      type: "select",
      mode: "ids",
      ids: ["5", "9"],
    });

    bridge.stopShareAudio();
    expect(JSON.parse(ws.sent.at(-1) ?? "")).toEqual({
      type: "select",
      mode: "none",
    });
  });

  it("delivers binary frames only while a share is tapping", async () => {
    const { bridge } = await connectBridge();
    const ws = FakeWebSocket.instances.at(-1) as FakeWebSocket;

    const frames: unknown[] = [];
    bridge.setAudioDataHandler((frame) => frames.push(frame));

    // Handler set, but no selection: policy says no frames.
    ws.receiveBinary(
      encodeLayerFrame({
        sourceId: "5",
        samples: new Float32Array([0.5, -0.5]),
        channels: 2,
        sampleRate: 48_000,
      }),
    );
    expect(frames).toHaveLength(0);

    bridge.startShareAudio({ mode: "all" });
    ws.receiveBinary(
      encodeLayerFrame({
        sourceId: "5",
        samples: new Float32Array([0.5, -0.5]),
        channels: 2,
        sampleRate: 48_000,
      }),
    );

    expect(frames).toHaveLength(1);
    const frame = frames[0] as {
      sourceId: string;
      channels: number;
      sampleRate: number;
    };
    expect(frame.sourceId).toBe("5");
    expect(frame.channels).toBe(2);
    expect(frame.sampleRate).toBe(48_000);

    bridge.setAudioDataHandler(null);
    ws.receiveBinary(
      encodeLayerFrame({
        sourceId: "5",
        samples: new Float32Array([1]),
        channels: 1,
        sampleRate: 48_000,
      }),
    );
    expect(frames).toHaveLength(1);
  });

  it("drops malformed frames and unknown messages without dying", async () => {
    const { bridge } = await connectBridge();
    const ws = FakeWebSocket.instances.at(-1) as FakeWebSocket;

    bridge.startShareAudio({ mode: "all" });
    const frames: unknown[] = [];
    bridge.setAudioDataHandler((frame) => frames.push(frame));

    expect(() => ws.receiveBinary(new ArrayBuffer(3))).not.toThrow();
    expect(() => ws.receiveRaw("{not json")).not.toThrow();
    expect(() =>
      ws.receiveRaw(JSON.stringify({ type: "mystery" })),
    ).not.toThrow();
    expect(() =>
      ws.receiveRaw(
        JSON.stringify({ type: "error", message: "engine hiccup" }),
      ),
    ).not.toThrow();
    expect(frames).toHaveLength(0);
  });
});
