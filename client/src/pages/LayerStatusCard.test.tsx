// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayerProbeResult } from "../layer/probe";
import type { LayerConnectionDeps } from "../layer/layerBridge";
import { FakeWebSocket } from "../testing/fakeWebSocket";
import {
  LAYER_BUSY_MESSAGE,
  LAYER_NOT_ALLOWED_MESSAGE,
  LAYER_PROTOCOL_VERSION,
} from "@amphi/shared/layer";
import { LayerStatusCard } from "./LayerStatusCard";
import "../i18n"; // initializes i18next for useTranslation

/* The card is a diagnostic: probe states, one test connection that
 * hangs up on welcome. These tests drive it through its whole map —
 * missing, ready, ok, refused — with the probe and the socket
 * faked. */

const probeUp = (): Promise<LayerProbeResult> =>
  Promise.resolve({
    status: "ok",
    daemonVersion: "0.1.0",
    protocol: LAYER_PROTOCOL_VERSION,
  });
const probeDown = (): Promise<LayerProbeResult> =>
  Promise.resolve({ status: "absent" });

/** The card's connection rides the fake socket; the browser always
 *  grants (the LNA question is the room's concern). */
const onFake: LayerConnectionDeps = {
  webSocket: FakeWebSocket as unknown as typeof WebSocket,
  permission: async () => "granted",
  probe: probeUp,
  log: () => {},
};

/** Waits for the card's attempt to create its socket. */
async function nextSocket(): Promise<FakeWebSocket> {
  return vi.waitFor(() => {
    const ws = FakeWebSocket.instances.at(-1);
    expect(ws).toBeDefined();
    return ws as FakeWebSocket;
  });
}

beforeEach(() => {
  FakeWebSocket.instances.length = 0;
});

describe("LayerStatusCard", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("reports a missing daemon, and re-checks on demand", async () => {
    render(<LayerStatusCard probe={probeDown} connectionDeps={onFake} />);

    expect(
      await screen.findByText(/not installed or not running/i),
    ).toBeDefined();

    // Still missing after a re-check: same line, no test button.
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() =>
      expect(screen.getByText(/not installed or not running/i)).toBeDefined(),
    );
    expect(
      screen.queryByRole("button", { name: "Test connection" }),
    ).toBeNull();
  });

  it("offers a test when the daemon is up", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    expect(await screen.findByText(/is running/i)).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Test connection" }),
    ).toBeDefined();
  });

  it("a passing test connects, reads welcome, hangs up, says ok", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    fireEvent.click(await screen.findByRole("button", { name: "Test connection" }));

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });

    expect(await screen.findByText(/works with this site/i)).toBeDefined();

    // The single-client rule: welcome read means hang up at once.
    await waitFor(() => expect(ws.isClosed).toBe(true));
  });

  it("a version-mismatched daemon reads daemon-outdated", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    fireEvent.click(await screen.findByRole("button", { name: "Test connection" }));

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "unsupported-protocol", protocol: 0 });

    expect(await screen.findByText(/too old/i)).toBeDefined();
  });

  it("a refused origin lands on failed, with a retry", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    fireEvent.click(await screen.findByRole("button", { name: "Test connection" }));

    const ws = await nextSocket();
    ws.open();
    ws.close();

    expect(await screen.findByText(/tray menu shows allowed sites/i)).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Test connection" }),
    ).toBeDefined();
  });

  it("the single-client refusal reads busy, with a retry", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    fireEvent.click(await screen.findByRole("button", { name: "Test connection" }));

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "error", message: LAYER_BUSY_MESSAGE });

    expect(
      await screen.findByText(/another tab or window/i),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Test connection" }),
    ).toBeDefined();
  });

  it("the origin-gate refusal reads not-allowed, with a retry", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    fireEvent.click(await screen.findByRole("button", { name: "Test connection" }));

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "error", message: LAYER_NOT_ALLOWED_MESSAGE });

    expect(await screen.findByText(/add it from the tray/i)).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Test connection" }),
    ).toBeDefined();
  });
});
