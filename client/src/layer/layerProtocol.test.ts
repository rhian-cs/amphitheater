import { describe, expect, it } from "vitest";
import {
  LAYER_DAEMON_NAME,
  LAYER_DEFAULT_PORT,
  LAYER_LAUNCH_URL,
  LAYER_PROTOCOL_VERSION,
  layerSubprotocol,
  decodeLayerFrame,
  encodeLayerFrame,
  layerHealthUrl,
  layerWsUrl,
  parseLayerClientMessage,
  parseLayerDaemonMessage,
  parseLayerHealth,
} from "@amphi/shared/layer";

describe("layer urls + constants", () => {
  it("builds loopback urls on the fixed port", () => {
    expect(layerHealthUrl()).toBe("http://127.0.0.1:58823/health");
    expect(layerWsUrl()).toBe("ws://127.0.0.1:58823");
    expect(layerHealthUrl(6000)).toBe("http://127.0.0.1:6000/health");
    expect(layerWsUrl(6000)).toBe("ws://127.0.0.1:6000");
  });

  it("pins the protocol identity", () => {
    expect(LAYER_DEFAULT_PORT).toBe(58823);
    expect(layerSubprotocol()).toBe("amphitheater-audio-v1");
    expect(layerSubprotocol()).toBe(`amphitheater-audio-v${LAYER_PROTOCOL_VERSION}`);
    expect(LAYER_PROTOCOL_VERSION).toBe(1);
    expect(LAYER_DAEMON_NAME).toBe("amphitheater-audio-layer");
    // The Rust side pins the same literal (BL1); the OS starts the
    // daemon on exactly this string — no path, no query, no slash.
    expect(LAYER_LAUNCH_URL).toBe("amphitheater://audio-layer");
  });
});

describe("layer frame codec", () => {
  it("round-trips a frame", () => {
    const buffer = encodeLayerFrame({
      sourceId: "42",
      samples: new Float32Array([0.5, -0.25, 0.125, -1]),
      channels: 2,
      sampleRate: 48_000,
    });

    const frame = decodeLayerFrame(buffer);
    expect(frame).not.toBeNull();
    expect(frame?.sourceId).toBe("42");
    expect(frame?.channels).toBe(2);
    expect(frame?.sampleRate).toBe(48_000);
    expect(Array.from(frame?.samples ?? [])).toEqual([0.5, -0.25, 0.125, -1]);
  });

  it("pads source ids so the payload starts 4-aligned", () => {
    const buffer = encodeLayerFrame({
      sourceId: "123", // 3 bytes → id ends at 13, pad 3
      samples: new Float32Array([0.25]),
      channels: 1,
      sampleRate: 48_000,
    });

    // header = 16, payload = 4 → 20 bytes, payload 4-aligned.
    expect(buffer.byteLength).toBe(20);
    expect(new DataView(buffer).getUint8(15)).toBe(0);

    const frame = decodeLayerFrame(buffer);
    expect(frame?.sourceId).toBe("123");
    expect(frame?.samples[0]).toBeCloseTo(0.25);
  });

  it("rejects malformed buffers without throwing", () => {
    const good = encodeLayerFrame({
      sourceId: "7",
      samples: new Float32Array([1, -1]),
      channels: 2,
      sampleRate: 48_000,
    });

    // Truncated, empty, and sliced-junk frames all read as null.
    expect(decodeLayerFrame(new ArrayBuffer(0))).toBeNull();
    expect(decodeLayerFrame(good.slice(0, 5))).toBeNull();

    const junk = new DataView(new ArrayBuffer(16));
    junk.setUint32(0, 99, true); // channels above the ceiling
    junk.setUint32(4, 48_000, true);
    junk.setUint16(8, 1, true);
    expect(decodeLayerFrame(junk.buffer)).toBeNull();

    // Payload not a whole number of frames.
    const ragged = new ArrayBuffer(10 + 4 + 5);
    const view = new DataView(ragged);
    view.setUint32(0, 2, true);
    view.setUint32(4, 48_000, true);
    view.setUint16(8, 1, true);
    expect(decodeLayerFrame(ragged)).toBeNull();
  });
});

describe("parseLayerClientMessage", () => {
  it("accepts the three messages", () => {
    expect(parseLayerClientMessage({ type: "refresh" })).toEqual({
      type: "refresh",
    });
    expect(
      parseLayerClientMessage({ type: "hello", origin: "o", client: "c" }),
    ).toEqual({ type: "hello", origin: "o", client: "c" });
    expect(
      parseLayerClientMessage({ type: "select", mode: "ids", ids: ["1"] }),
    ).toEqual({ type: "select", mode: "ids", ids: ["1"] });
    expect(parseLayerClientMessage({ type: "select", mode: "all" })).toEqual({
      type: "select",
      mode: "all",
    });
  });

  it("ignores extra fields, rejects wrong shapes", () => {
    expect(parseLayerClientMessage({ type: "refresh", future: true })).toEqual({
      type: "refresh",
    });
    expect(
      parseLayerClientMessage({ type: "select", mode: "maybe" }),
    ).toBeNull();
    expect(parseLayerClientMessage({ type: "select", ids: [1] })).toBeNull();
    expect(parseLayerClientMessage({ type: "hello", origin: 4 })).toBeNull();
    expect(parseLayerClientMessage("hello")).toBeNull();
    expect(parseLayerClientMessage({ type: "goodbye" })).toBeNull();
  });
});

describe("parseLayerDaemonMessage", () => {
  it("accepts the four messages", () => {
    expect(
      parseLayerDaemonMessage({ type: "welcome", daemon: "0.1", protocol: 1 }),
    ).toEqual({ type: "welcome", daemon: "0.1", protocol: 1 });
    expect(
      parseLayerDaemonMessage({ type: "unsupported-protocol", protocol: 2 }),
    ).toEqual({ type: "unsupported-protocol", protocol: 2 });
    expect(parseLayerDaemonMessage({ type: "unsupported-protocol" })).toBeNull();
    expect(
      parseLayerDaemonMessage({
        type: "sources",
        sources: [{ id: "5", name: "firefox", pid: 5 }],
      }),
    ).toEqual({
      type: "sources",
      sources: [{ id: "5", name: "firefox", pid: 5 }],
    });
    expect(parseLayerDaemonMessage({ type: "error", message: "boom" })).toEqual(
      { type: "error", message: "boom" },
    );
  });

  it("rejects bad sources", () => {
    expect(
      parseLayerDaemonMessage({ type: "sources", sources: "none" }),
    ).toBeNull();
    expect(
      parseLayerDaemonMessage({
        type: "sources",
        sources: [{ id: "5", name: "x", pid: -1 }],
      }),
    ).toBeNull();
    expect(
      parseLayerDaemonMessage({
        type: "sources",
        sources: [{ id: "5", name: "x", pid: 1.5 }],
      }),
    ).toBeNull();
    expect(
      parseLayerDaemonMessage({ type: "welcome", daemon: "0.1" }),
    ).toBeNull();
  });
});

describe("parseLayerHealth", () => {
  const health = { name: LAYER_DAEMON_NAME, version: "0.1.0", protocol: 1 };

  it("accepts the daemon's health body", () => {
    expect(parseLayerHealth(health)).toEqual(health);
  });

  it("rejects other tenants and junk", () => {
    expect(parseLayerHealth({ ...health, name: "someone-else" })).toBeNull();
    expect(parseLayerHealth({ ...health, version: 3 })).toBeNull();
    expect(parseLayerHealth(null)).toBeNull();
  });
});
