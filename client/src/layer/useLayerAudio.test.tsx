// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAYER_LAUNCH_URL, LAYER_PROTOCOL_VERSION } from "@amphi/shared/layer";
import { FakeWebSocket } from "../testing/fakeWebSocket";
import { useLayerAudio } from "./useLayerAudio";

beforeEach(() => {
  FakeWebSocket.instances.length = 0;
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
  it("never connects on mount — the share flow owns the gesture", async () => {
    const { result } = renderHook(() =>
      useLayerAudio({
        ...daemonUp,
        permission: async () => "granted",
      }),
    );

    await waitFor(() => expect(result.current.permission).toBe("granted"));
    // Granted, daemon healthy, page loaded: still no socket. Room
    // visits (every tab) must not race for the single client slot.
    expect(result.current.state).toBe("idle");
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it("connects on click and exposes the bridge", async () => {
    const { result } = renderHook(() =>
      useLayerAudio({
        ...daemonUp,
        permission: async () => "granted",
      }),
    );

    act(() => result.current.connect());
    await welcome();

    await waitFor(() => expect(result.current.state).toBe("connected"));
    expect(result.current.bridge).not.toBeNull();
  });

  it("disconnect bails out of an in-flight connect back to idle", async () => {
    const { result } = renderHook(() => useLayerAudio(daemonUp));

    act(() => result.current.connect());

    // Mid-connect: the socket exists but the daemon has not opened it.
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

  it("launches from absent through the bridge, and stops on disconnect", async () => {
    const openUrl = vi.fn();
    const { result } = renderHook(() =>
      useLayerAudio({
        ...daemonUp,
        probe: async () => ({ status: "absent" as const }),
        openUrl,
      }),
    );

    act(() => result.current.connect());
    await waitFor(() => expect(result.current.state).toBe("absent"));

    // jsdom has no matchMedia: a fine pointer by default.
    expect(result.current.canLaunch).toBe(true);

    act(() => result.current.launch());
    await waitFor(() => expect(result.current.state).toBe("launching"));
    expect(openUrl).toHaveBeenCalledWith(LAYER_LAUNCH_URL);

    act(() => result.current.disconnect());

    expect(result.current.state).toBe("idle");
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
});
