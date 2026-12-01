import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DesktopAudioApp } from "@amphi/shared/appaudio";
import {
  LAYER_BUSY_MESSAGE,
  LAYER_DEFAULT_PORT,
  LAYER_LAUNCH_URL,
  LAYER_NOT_ALLOWED_MESSAGE,
  LAYER_PROTOCOL_VERSION,
  layerSubprotocol,
  encodeLayerFrame,
} from "@amphi/shared/layer";
import { FakeWebSocket } from "../testing/fakeWebSocket";
import {
  LAYER_LAUNCH_POLL_INTERVAL_MS,
  LAYER_LAUNCH_WAIT_MS,
} from "./launch";
import { createLayerConnection, type LayerConnectionDeps } from "./layerBridge";
import type { LayerPermission } from "./probe";

beforeEach(() => {
  FakeWebSocket.instances.length = 0;
});

/** The daemon always probes healthy and the browser always grants.
 *  openUrl is injected so no test ever touches location.assign. */
const daemonUp: LayerConnectionDeps = {
  webSocket: FakeWebSocket as unknown as typeof WebSocket,
  permission: async () => "granted",
  probe: async () => ({
    status: "ok",
    daemonVersion: "0.1.0",
    protocol: LAYER_PROTOCOL_VERSION,
  }),
  openUrl: () => {},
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

describe("launch flow", () => {
  /** A daemon the OS has not started yet: absent until `start()`. */
  function startedLater() {
    let up = false;

    return {
      probe: vi.fn(async () =>
        up
          ? { status: "ok" as const, daemonVersion: "0.2.0", protocol: 1 }
          : { status: "absent" as const },
      ),
      start: () => {
        up = true;
      },
    };
  }

  it("navigates only from absent — anywhere else there is nothing to launch", async () => {
    const openUrl = vi.fn();
    const connection = createLayerConnection({ ...daemonUp, openUrl });

    await connection.launch();

    expect(openUrl).not.toHaveBeenCalled();
    expect(connection.state).toBe("idle");
  });

  it("navigates once inside the click, polls quickly, connects once up", async () => {
    vi.useFakeTimers();
    try {
      const daemon = startedLater();
      const openUrl = vi.fn();
      const connection = createLayerConnection({
        ...daemonUp,
        probe: daemon.probe,
        openUrl,
      });

      await connection.connect();
      expect(connection.state).toBe("absent");

      const pending = connection.launch();
      // Synchronous, before the first await: the navigation ran in
      // the click's own task, where the browser's gesture is live.
      expect(openUrl).toHaveBeenCalledTimes(1);
      expect(openUrl).toHaveBeenCalledWith(LAYER_LAUNCH_URL);
      expect(connection.state).toBe("launching");
      // The poll is the quick probe — no 90 s prompt wait per ask.
      expect(daemon.probe).toHaveBeenLastCalledWith("granted", { quick: true });

      // The prompt, the exe starting… the daemon binds mid-wait.
      await vi.advanceTimersByTimeAsync(LAYER_LAUNCH_POLL_INTERVAL_MS);
      daemon.start();
      await vi.advanceTimersByTimeAsync(LAYER_LAUNCH_POLL_INTERVAL_MS);

      const ws = await nextSocket();
      ws.open();
      ws.receive({ type: "welcome", daemon: "0.2.0", protocol: 1 });
      await pending;

      expect(connection.state).toBe("connected");
      expect(openUrl).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads absent again once the budget is spent — no socket, no retry", async () => {
    vi.useFakeTimers();
    try {
      const openUrl = vi.fn();
      const connection = createLayerConnection({
        ...daemonUp,
        probe: async () => ({ status: "absent" }),
        openUrl,
      });

      await connection.connect();
      const pending = connection.launch();
      await vi.advanceTimersByTimeAsync(LAYER_LAUNCH_WAIT_MS);
      await pending;

      expect(connection.state).toBe("absent");
      expect(openUrl).toHaveBeenCalledTimes(1);
      expect(FakeWebSocket.instances).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("close() mid-wait returns to idle and the poll stops", async () => {
    vi.useFakeTimers();
    try {
      const daemon = startedLater();
      const openUrl = vi.fn();
      const connection = createLayerConnection({
        ...daemonUp,
        probe: daemon.probe,
        openUrl,
      });

      await connection.connect();
      const pending = connection.launch();
      expect(connection.state).toBe("launching");

      connection.close();
      await pending;

      const polls = daemon.probe.mock.calls.length;
      // The daemon comes up after the user gave up: nothing listens.
      daemon.start();
      await vi.advanceTimersByTimeAsync(LAYER_LAUNCH_WAIT_MS);

      expect(connection.state).toBe("idle");
      expect(daemon.probe).toHaveBeenCalledTimes(polls);
      expect(FakeWebSocket.instances).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("connect() during a launch rides the same flow — no second navigation", async () => {
    vi.useFakeTimers();
    try {
      const daemon = startedLater();
      const openUrl = vi.fn();
      const connection = createLayerConnection({
        ...daemonUp,
        probe: daemon.probe,
        openUrl,
      });

      await connection.connect();
      const pending = connection.launch();
      const polls = daemon.probe.mock.calls.length;

      // Not the same promise object (connect is async), but the same
      // flow: no navigation, no probe, and both settle together.
      const during = connection.connect();
      expect(openUrl).toHaveBeenCalledTimes(1);
      expect(daemon.probe).toHaveBeenCalledTimes(polls);
      expect(connection.state).toBe("launching");

      connection.close();
      await Promise.all([pending, during]);

      expect(connection.state).toBe("idle");
      expect(FakeWebSocket.instances).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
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

  it("maps taps onto select messages — open selects, the last close selects none", async () => {
    const { bridge } = await connectBridge();
    const ws = FakeWebSocket.instances.at(-1) as FakeWebSocket;

    const tap = bridge.openAudioTap({ mode: "ids", ids: ["5", "9"] });
    expect(JSON.parse(ws.sent.at(-1) ?? "")).toEqual({
      type: "select",
      mode: "ids",
      ids: ["5", "9"],
    });

    tap.close();
    expect(JSON.parse(ws.sent.at(-1) ?? "")).toEqual({
      type: "select",
      mode: "none",
    });
  });

  it("delivers frames only to a tapping tap with a handler", async () => {
    const { bridge } = await connectBridge();
    const ws = FakeWebSocket.instances.at(-1) as FakeWebSocket;

    const tap = bridge.openAudioTap({ mode: "ids", ids: ["5"] });
    const seen: unknown[] = [];

    // Open tap, no handler yet: nothing to deliver to.
    ws.receiveBinary(frame("5"));
    expect(seen).toHaveLength(0);

    tap.setHandler((f) => seen.push(f));
    ws.receiveBinary(frame("5"));
    expect(seen).toHaveLength(1);

    // A source the tap doesn't claim is not its business.
    ws.receiveBinary(frame("9"));
    expect(seen).toHaveLength(1);

    const delivered = seen[0] as {
      sourceId: string;
      channels: number;
      sampleRate: number;
    };

    expect(delivered).toMatchObject({
      sourceId: "5",
      channels: 2,
      sampleRate: 48_000,
    });

    tap.setHandler(null);
    ws.receiveBinary(frame("5"));
    expect(seen).toHaveLength(1);
  });

  it("drops malformed frames and unknown messages without dying", async () => {
    const { bridge } = await connectBridge();
    const ws = FakeWebSocket.instances.at(-1) as FakeWebSocket;

    const seen: unknown[] = [];

    bridge.openAudioTap({ mode: "all" }).setHandler((f) => seen.push(f));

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
    expect(seen).toHaveLength(0);
  });
});

/** One binary frame off the daemon, for the given source. */
function frame(sourceId: string): ArrayBuffer {
  return encodeLayerFrame({
    sourceId,
    samples: new Float32Array([0.5, -0.5]),
    channels: 2,
    sampleRate: 48_000,
  });
}

/** Every select message the socket has sent, parsed. */
function selects(ws: FakeWebSocket) {
  return ws.sent
    .map((raw) => JSON.parse(raw) as { type: string })
    .filter((message) => message.type === "select");
}

describe("taps (v7: several streams, one union)", () => {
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

  it("two taps → one union; closing one → the remainder; the last → none", async () => {
    const { bridge, ws } = await connectBridge();

    const a = bridge.openAudioTap({ mode: "ids", ids: ["5", "9"] });
    const b = bridge.openAudioTap({ mode: "ids", ids: ["9", "70"] });

    // The shared id is deduplicated — the daemon wants a set.
    expect(selects(ws)).toEqual([
      { type: "select", mode: "ids", ids: ["5", "9"] },
      { type: "select", mode: "ids", ids: ["5", "9", "70"] },
    ]);

    b.close();
    expect(selects(ws).at(-1)).toEqual({
      type: "select",
      mode: "ids",
      ids: ["5", "9"],
    });

    a.close();
    expect(selects(ws).at(-1)).toEqual({ type: "select", mode: "none" });
  });

  it("an unchanged union is not re-sent — A's taps are never touched because B came or went", async () => {
    const { bridge, ws } = await connectBridge();

    const a = bridge.openAudioTap({ mode: "ids", ids: ["5", "9"] });

    // B's claim is a subset of A's: the union stays [5, 9].
    const b = bridge.openAudioTap({ mode: "ids", ids: ["5"] });
    expect(selects(ws)).toHaveLength(1);

    b.close();
    expect(selects(ws)).toHaveLength(1);

    // An idempotent repeat, and a none-tap, change nothing either.
    b.close();
    bridge.openAudioTap({ mode: "none" });
    expect(selects(ws)).toHaveLength(1);

    a.close();
    expect(selects(ws).at(-1)).toEqual({ type: "select", mode: "none" });
  });

  it("a tap in all mode takes the whole union, and gives it back on close", async () => {
    const { bridge, ws } = await connectBridge();

    bridge.openAudioTap({ mode: "ids", ids: ["5"] });
    const all = bridge.openAudioTap({ mode: "all" });
    expect(selects(ws).at(-1)).toEqual({ type: "select", mode: "all" });

    all.close();
    expect(selects(ws).at(-1)).toEqual({
      type: "select",
      mode: "ids",
      ids: ["5"],
    });
  });

  it("frames route by sourceId to every tap that claims them; unclaimed frames are dropped", async () => {
    const { bridge, ws } = await connectBridge();
    const a: string[] = [];
    const b: string[] = [];

    bridge
      .openAudioTap({ mode: "ids", ids: ["5", "9"] })
      .setHandler((f) => a.push(f.sourceId));
    bridge
      .openAudioTap({ mode: "ids", ids: ["9", "70"] })
      .setHandler((f) => b.push(f.sourceId));

    ws.receiveBinary(frame("5")); // A's alone
    ws.receiveBinary(frame("9")); // claimed by both — the picker forbids overlap, the router doesn't care
    ws.receiveBinary(frame("70")); // B's alone
    ws.receiveBinary(frame("99")); // a stale union racing a close: dropped

    expect(a).toEqual(["5", "9"]);
    expect(b).toEqual(["9", "70"]);
  });

  it("a closed tap gets nothing, and a handler set after close is moot", async () => {
    const { bridge, ws } = await connectBridge();
    const seen: unknown[] = [];

    const tap = bridge.openAudioTap({ mode: "all" });
    tap.close();
    tap.setHandler((f) => seen.push(f));

    ws.receiveBinary(frame("5"));
    expect(seen).toHaveLength(0);
  });

  it("a drop ends every tap — a feeder's later close() sends nothing", async () => {
    const { connection, bridge, ws } = await connectBridge();
    const tap = bridge.openAudioTap({ mode: "ids", ids: ["5"] });

    // Not close() — the wire just vanished; the session is torn down.
    ws.close();
    expect(connection.state).toBe("failed");

    const sent = selects(ws).length;

    tap.close();
    expect(selects(ws)).toHaveLength(sent);
  });
});
