import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LAYER_LAUNCH_POLL_INTERVAL_MS,
  canLaunchFromPage,
  waitForLayer,
} from "./launch";

const OK = { status: "ok", daemonVersion: "0.2.0", protocol: 1 } as const;
const ABSENT = { status: "absent" } as const;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("canLaunchFromPage", () => {
  it("says yes without a window (node) and without matchMedia (jsdom)", () => {
    expect(typeof window).toBe("undefined");
    expect(canLaunchFromPage()).toBe(true);

    vi.stubGlobal("window", {});
    expect(canLaunchFromPage()).toBe(true);
  });

  it("says no only when the primary pointer is coarse", () => {
    vi.stubGlobal("window", {
      matchMedia: (query: string) => ({
        matches: query === "(pointer: coarse)",
      }),
    });
    expect(canLaunchFromPage()).toBe(false);

    // A touchscreen laptop: coarse somewhere, fine as the primary.
    vi.stubGlobal("window", {
      matchMedia: (query: string) => ({
        matches: query !== "(pointer: coarse)",
      }),
    });
    expect(canLaunchFromPage()).toBe(true);
  });
});

describe("waitForLayer", () => {
  it("resolves with the first ok answer — no poll spent", async () => {
    const probe = vi.fn(async () => OK);

    await expect(waitForLayer(probe)).resolves.toEqual(OK);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("polls on the cadence until the daemon answers", async () => {
    vi.useFakeTimers();
    const answers = [ABSENT, ABSENT, OK];
    const probe = vi.fn(async () => answers.shift() ?? OK);

    const waiting = waitForLayer(probe);
    await vi.advanceTimersByTimeAsync(2 * LAYER_LAUNCH_POLL_INTERVAL_MS);

    await expect(waiting).resolves.toEqual(OK);
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it("returns the last answer once the budget is spent, and stops", async () => {
    vi.useFakeTimers();
    const probe = vi.fn(async () => ABSENT);

    const waiting = waitForLayer(probe, { waitMs: 5000, intervalMs: 1000 });
    await vi.advanceTimersByTimeAsync(5000);

    await expect(waiting).resolves.toEqual(ABSENT);
    // Probes at 0–5 s: the one at the budget line is the last.
    expect(probe).toHaveBeenCalledTimes(6);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(probe).toHaveBeenCalledTimes(6);
  });

  it("a probe that throws reads absent — the wait goes on, and settles", async () => {
    vi.useFakeTimers();
    const probe = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue(ABSENT);

    const waiting = waitForLayer(probe, { waitMs: 5000 });
    await vi.advanceTimersByTimeAsync(LAYER_LAUNCH_POLL_INTERVAL_MS);
    // The throw is one bad answer, not the end of the wait.
    expect(probe).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(5000);
    await expect(waiting).resolves.toEqual(ABSENT);
  });

  it("rejects with the abort reason — a probe in flight doesn't re-arm it", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    let release: (result: typeof ABSENT) => void = () => {};
    const probe = vi.fn(
      () =>
        new Promise<typeof ABSENT>((resolve) => {
          release = resolve;
        }),
    );

    const waiting = waitForLayer(probe, { signal: controller.signal });
    controller.abort();

    await expect(waiting).rejects.toBe(controller.signal.reason);

    // The in-flight probe answers late; the wait is already over.
    release(ABSENT);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("rejects up front when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const probe = vi.fn(async () => OK);

    await expect(
      waitForLayer(probe, { signal: controller.signal }),
    ).rejects.toBe(controller.signal.reason);
    expect(probe).not.toHaveBeenCalled();
  });
});
