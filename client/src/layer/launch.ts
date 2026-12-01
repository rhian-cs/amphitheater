/**
 * The browser launch (Task 12 BL3): when no Audio Layer answers the
 * probe, the page navigates to the scheme URL and the OS starts
 * whichever daemon registered it (BL2). The navigation is the
 * browser's external-protocol prompt — a human click on our side, a
 * human "Open" on the browser's — and everything after it is pure
 * time, so the tests run on fake timers.
 */

import type { LayerProbeResult } from "./probe";

/** Poll cadence: a started daemon binds in well under a second —
 *  the browser prompt is where the time goes. */
export const LAYER_LAUNCH_POLL_INTERVAL_MS = 1000;

/** The whole budget: a slow reader of the prompt, a first-run
 *  SmartScreen ("More info → Run anyway"), Defender's first-look
 *  cloud check (≤10 s), engine start. Past it the page reads absent
 *  again and the user clicks again — the navigation is NEVER retried
 *  on its own (Chrome's anti-flood refuses a second request and the
 *  page would look broken). */
export const LAYER_LAUNCH_WAIT_MS = 60_000;

const COARSE_POINTER_QUERY = "(pointer: coarse)";

/**
 * Whether this page can offer the launch: false only when the
 * primary pointer is coarse (phones, tablets — no daemon to start
 * there). Feature-detected, not assumed: node has no window, jsdom
 * no matchMedia; both answer "yes" rather than throw.
 */
export function canLaunchFromPage(): boolean {
  if (typeof window === "undefined") return true;
  if (typeof window.matchMedia !== "function") return true;

  return !window.matchMedia(COARSE_POINTER_QUERY).matches;
}

/**
 * Waits for the daemon to come up: polls until it answers, the
 * budget is spent (the last answer is returned), or the wait is
 * aborted (rejects with the abort reason). A probe that throws
 * reads absent — probe.ts's rule for every failure — so the wait
 * always settles; it never hangs on a bad poll.
 */
export function waitForLayer(
  probe: () => Promise<LayerProbeResult>,
  {
    intervalMs = LAYER_LAUNCH_POLL_INTERVAL_MS,
    waitMs = LAYER_LAUNCH_WAIT_MS,
    signal,
  }: {
    intervalMs?: number;
    waitMs?: number;
    signal?: AbortSignal;
  } = {},
): Promise<LayerProbeResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }

    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason);
    };

    const settle = (result: LayerProbeResult): void => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };

    signal?.addEventListener("abort", onAbort, { once: true });

    const poll = async (): Promise<void> => {
      let result: LayerProbeResult;
      try {
        result = await probe();
      } catch {
        result = { status: "absent" };
      }

      // Aborted mid-probe: the rejection already happened, and this
      // continuation must not re-arm the timer.
      if (signal?.aborted) return;

      if (result.status === "ok" || Date.now() - startedAt >= waitMs) {
        settle(result);
        return;
      }

      timer = setTimeout(() => void poll(), intervalMs);
    };

    void poll();
  });
}
