// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LayerProbeResult } from "../layer/probe";
import type { LayerConnectionDeps } from "../layer/layerBridge";
import {
  LAYER_LAUNCH_POLL_INTERVAL_MS,
  LAYER_LAUNCH_WAIT_MS,
} from "../layer/launch";
import { FakeWebSocket } from "../testing/fakeWebSocket";
import {
  LAYER_BUSY_MESSAGE,
  LAYER_LAUNCH_URL,
  LAYER_NOT_ALLOWED_MESSAGE,
  LAYER_PROTOCOL_VERSION,
} from "@amphi/shared/layer";
import { LayerStatusCard } from "./LayerStatusCard";
import "../i18n"; // initializes i18next for useTranslation

/* The card is a diagnostic: probe states, one test connection that
 * hangs up on welcome, and since BL4 the launch — Open hands the
 * scheme to the OS and the card waits. These tests drive it through
 * its whole map — missing, opening, ready, ok, refused — with the
 * probe, the socket and the navigation faked. */

const OPEN = "Open Amphitheater Audio Layer";
const DOWN: LayerProbeResult = { status: "absent" };
const UP: LayerProbeResult = {
  status: "ok",
  daemonVersion: "0.1.0",
  protocol: LAYER_PROTOCOL_VERSION,
};

const probeUp = (): Promise<LayerProbeResult> => Promise.resolve(UP);
const probeDown = (): Promise<LayerProbeResult> => Promise.resolve(DOWN);

/** Never navigates for real: every row that can show Open passes this. */
const openUrl = vi.fn();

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

/** The card with the daemon down and the launch on offer: waits for
 * the Open button, then puts the clock under fake timers BEFORE the
 * click so the wait's poll is on the fake clock. One click: the
 * navigation runs synchronously and the waiting line replaces
 * "missing". */
async function openFromMissing(probe = vi.fn(probeDown)) {
  const view = render(
    <LayerStatusCard
      probe={probe}
      connectionDeps={onFake}
      openUrl={openUrl}
      canLaunch
    />,
  );
  const button = await screen.findByRole("button", { name: OPEN });
  vi.useFakeTimers();
  fireEvent.click(button);

  expect(openUrl).toHaveBeenCalledTimes(1);
  expect(openUrl).toHaveBeenCalledWith(LAYER_LAUNCH_URL);
  expect(
    screen.getByText(/waiting for the audio layer to start/i),
  ).toBeDefined();
  return { ...view, probe };
}

beforeEach(() => {
  FakeWebSocket.instances.length = 0;
  openUrl.mockClear();
});

describe("LayerStatusCard", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("reports a missing daemon, re-checks on demand, and offers nothing to launch on a page that can't", async () => {
    render(
      <LayerStatusCard
        probe={probeDown}
        connectionDeps={onFake}
        openUrl={openUrl}
        canLaunch={false}
      />,
    );

    expect(await screen.findByText(/not running — open it/i)).toBeDefined();
    expect(screen.queryByRole("button", { name: OPEN })).toBeNull();

    // Still missing after a re-check: same line, no test button.
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() =>
      expect(screen.getByText(/not running — open it/i)).toBeDefined(),
    );
    expect(
      screen.queryByRole("button", { name: "Test connection" }),
    ).toBeNull();
    expect(openUrl).not.toHaveBeenCalled();
  });

  it("offers Open when missing; one click navigates, and the daemon is found", async () => {
    // The initial check reads absent; the launch's first poll finds it.
    const probe = vi
      .fn<() => Promise<LayerProbeResult>>()
      .mockResolvedValueOnce(DOWN)
      .mockResolvedValue(UP);
    render(
      <LayerStatusCard
        probe={probe}
        connectionDeps={onFake}
        openUrl={openUrl}
        canLaunch
      />,
    );

    fireEvent.click(await screen.findByRole("button", { name: OPEN }));

    // Synchronous: navigated before the handler returned.
    expect(openUrl).toHaveBeenCalledTimes(1);
    expect(openUrl).toHaveBeenCalledWith(LAYER_LAUNCH_URL);
    expect(
      screen.getByText(/waiting for the audio layer to start/i),
    ).toBeDefined();

    expect(await screen.findByText(/is running/i)).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Test connection" }),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: OPEN })).toBeNull();
    expect(openUrl).toHaveBeenCalledTimes(1);
  });

  it("a spent budget reads missing again — one navigation, never a retry", async () => {
    const { probe } = await openFromMissing();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(
        LAYER_LAUNCH_WAIT_MS + LAYER_LAUNCH_POLL_INTERVAL_MS,
      );
    });

    expect(screen.getByText(/not running — open it/i)).toBeDefined();
    expect(screen.getByRole("button", { name: OPEN })).toBeDefined();
    expect(probe.mock.calls.length).toBeGreaterThan(10);
    expect(openUrl).toHaveBeenCalledTimes(1);
  });

  it("Check again ends the wait and looks afresh — the poll stops", async () => {
    const { probe } = await openFromMissing();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * LAYER_LAUNCH_POLL_INTERVAL_MS);
    });
    const polled = probe.mock.calls.length;
    expect(polled).toBeGreaterThan(2);

    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(screen.getByText(/looking for the audio layer/i)).toBeDefined();
    await act(async () => {});
    expect(screen.getByText(/not running — open it/i)).toBeDefined();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    // One probe for the re-check; the launch poll is gone.
    expect(probe.mock.calls.length).toBe(polled + 1);
    expect(openUrl).toHaveBeenCalledTimes(1);
  });

  it("a stale probe answer never overwrites a fresh one — Check again retires the probe in flight", async () => {
    // The mount's probe is held; Check again starts a second; the second
    // answers first (running), the first last (absent): the card keeps
    // the fresh answer. The same guard is what keeps a late probe's
    // setState off a page jsdom has already torn down.
    const answers: ((health: LayerProbeResult) => void)[] = [];
    const probe = vi.fn(
      () => new Promise<LayerProbeResult>((resolve) => answers.push(resolve)),
    );
    render(<LayerStatusCard probe={probe} connectionDeps={onFake} />);
    expect(probe).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(probe).toHaveBeenCalledTimes(2);

    answers[1]!(UP);
    await act(async () => {});
    expect(screen.getByText(/the audio layer is running/i)).toBeDefined();

    answers[0]!(DOWN);
    await act(async () => {});
    expect(screen.getByText(/the audio layer is running/i)).toBeDefined();
    expect(screen.queryByText(/not running/i)).toBeNull();
  });

  it("leaving the page ends the wait", async () => {
    const { probe, unmount } = await openFromMissing();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * LAYER_LAUNCH_POLL_INTERVAL_MS);
    });
    const polled = probe.mock.calls.length;

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(probe.mock.calls.length).toBe(polled);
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

    fireEvent.click(
      await screen.findByRole("button", { name: "Test connection" }),
    );

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "welcome", daemon: "0.1.0", protocol: 1 });

    expect(await screen.findByText(/works with this site/i)).toBeDefined();

    // The single-client rule: welcome read means hang up at once.
    await waitFor(() => expect(ws.isClosed).toBe(true));
  });

  it("a version-mismatched daemon reads daemon-outdated", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Test connection" }),
    );

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "unsupported-protocol", protocol: 0 });

    expect(await screen.findByText(/too old/i)).toBeDefined();
  });

  it("a refused origin lands on failed, with a retry", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Test connection" }),
    );

    const ws = await nextSocket();
    ws.open();
    ws.close();

    expect(
      await screen.findByText(/tray menu shows allowed sites/i),
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Test connection" }),
    ).toBeDefined();
  });

  it("the single-client refusal reads busy, with a retry", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Test connection" }),
    );

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "error", message: LAYER_BUSY_MESSAGE });

    expect(await screen.findByText(/another tab or window/i)).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Test connection" }),
    ).toBeDefined();
  });

  it("the origin-gate refusal reads not-allowed, with a retry", async () => {
    render(<LayerStatusCard probe={probeUp} connectionDeps={onFake} />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Test connection" }),
    );

    const ws = await nextSocket();
    ws.open();
    ws.receive({ type: "error", message: LAYER_NOT_ALLOWED_MESSAGE });

    expect(await screen.findByText(/add it from the tray/i)).toBeDefined();
    expect(
      screen.getByRole("button", { name: "Test connection" }),
    ).toBeDefined();
  });
});
