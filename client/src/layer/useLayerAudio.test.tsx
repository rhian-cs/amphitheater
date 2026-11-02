// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LAYER_PROTOCOL_VERSION } from "@amphi/shared/layer";
import { FakeWebSocket } from "../testing/fakeWebSocket";
import { layerMemoryStorage, useLayerAudio } from "./useLayerAudio";

beforeEach(() => {
  FakeWebSocket.instances.length = 0;
  localStorage.clear();
});

afterEach(cleanup);

/** Deps wired to a healthy daemon behind a fake socket. */
const daemonUp = {
  webSocket: FakeWebSocket as unknown as typeof WebSocket,
  probe: async () => ({
    status: "ok" as const,
    daemonVersion: "0.1.0",
    protocol: LAYER_PROTOCOL_VERSION,
  }),
};

async function welcome(): Promise<void> {
  const ws = await waitFor(() => {
    const latest = FakeWebSocket.instances.at(-1);
    expect(latest).toBeDefined();
    return latest as FakeWebSocket;
  });
  act(() => {
    ws.open();
    ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });
  });
}

describe("useLayerAudio connect policy", () => {
  it("stays idle without remembered intent, connects on gesture", async () => {
    const { result } = renderHook(() =>
      useLayerAudio({
        ...daemonUp,
        permission: async () => "granted",
      }),
    );

    await waitFor(() => expect(result.current.permission).toBe("granted"));
    // Granted but never connected here before: page load must not
    // fire the flow — the dialog's button owns that gesture.
    expect(result.current.state).toBe("idle");
    expect(FakeWebSocket.instances).toHaveLength(0);

    act(() => result.current.connect());
    await welcome();

    await waitFor(() => expect(result.current.state).toBe("connected"));
    expect(result.current.bridge).not.toBeNull();
  });

  it("auto-connects only with remembered intent and a grant", async () => {
    localStorage.setItem(
      layerMemoryStorage.key,
      JSON.stringify({ v: 1, value: { connected: true } }),
    );

    const { result } = renderHook(() =>
      useLayerAudio({
        ...daemonUp,
        permission: async () => "granted",
      }),
    );

    await welcome();
    await waitFor(() => expect(result.current.state).toBe("connected"));
  });

  it("never auto-connects while the permission is prompt", async () => {
    localStorage.setItem(
      layerMemoryStorage.key,
      JSON.stringify({ v: 1, value: { connected: true } }),
    );

    const { result } = renderHook(() =>
      useLayerAudio({
        ...daemonUp,
        permission: async () => "prompt",
      }),
    );

    await waitFor(() => expect(result.current.permission).toBe("prompt"));
    expect(result.current.state).toBe("idle");
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("disconnect bails out of the pairing window back to idle", async () => {
    const { result } = renderHook(() => useLayerAudio(daemonUp));

    act(() => result.current.connect());

    // Mid-pairing: the socket exists but the daemon has not opened it.
    const ws = await waitFor(() => {
      const latest = FakeWebSocket.instances.at(-1);
      expect(latest).toBeDefined();
      return latest as FakeWebSocket;
    });

    act(() => result.current.disconnect());

    expect(result.current.state).toBe("idle");
    expect(result.current.bridge).toBeNull();
    expect(ws.isClosed).toBe(true);
  });

  it("remembers the first successful connect", async () => {
    const { result } = renderHook(() =>
      useLayerAudio({
        ...daemonUp,
        permission: async () => "prompt",
      }),
    );

    act(() => result.current.connect());
    await welcome();

    await waitFor(() => expect(result.current.state).toBe("connected"));
    expect(localStorage.getItem(layerMemoryStorage.key)).toBe(
      JSON.stringify({ v: 1, value: { connected: true } }),
    );
  });
});
