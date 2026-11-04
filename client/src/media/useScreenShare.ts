import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AppAudioBridge,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";
import {
  startScreenShare,
  toShareError,
  type ScreenShare,
  type ShareErrorCode,
  type ShareTransport,
} from "./shareClient";
import type { ShareProfile } from "./shareProfile";

/** The share as the UI sees it — one phase at a time, like the connection. */
export type ScreenShareState =
  | { phase: "idle" }
  | { phase: "starting" }
  | { phase: "sharing"; stream: MediaStream }
  | { phase: "failed"; code: Exclude<ShareErrorCode, "capture-cancelled"> };

/** A start attempt must settle within this, or the watchdog fails it.
 *
 * Why a watchdog at all: the Electron portal paths have more than one
 * way to strand a capture (Wayland's getSources rejection is caught
 * in the shell's handler, but history says not every flavor will be
 * — electron#39112 / #47980). The user always has Cancel while
 * starting; the watchdog is the unattended case. It must outlast a
 * leisurely picker sit, so 30s — wrongly timed costs one click. */
const ATTEMPT_TIMEOUT_MS = 30_000;

/** What a start carries besides the profile: the per-app audio
 * choice plus the bridge it came from (the Linux shell or a
 * connected Audio Layer) — pure passthrough to the starter. */
export type ScreenShareStartDeps = {
  audio?: DesktopAudioSelection;
  bridge?: AppAudioBridge;
};

export type ScreenShareSession = {
  share: ScreenShareState;
  /**
   * Captures and publishes the screen at a profile; no-op unless
   * idle. The deps ride through to the starter (per-app audio
   * choice — 5c — and the bridge it came from).
   */
  start: (profile: ShareProfile, deps?: ScreenShareStartDeps) => void;
  /** Stops the live share (idle again once the teardown settles). */
  stop: () => void;
  /**
   * Abandons a start that hasn't settled: idle immediately, and a
   * late-arriving capture is stopped rather than adopted.
   */
  cancel: () => void;
  /**
   * ROOM6: re-publish the live capture under a fresh server identity
   * (a restart is a fresh join). No-op unless sharing. Serialized:
   * back-to-back calls (a double restart, say) queue, one pipeline
   * at a time. A failure stops the capture and lands `failed` — the
   * honest "Try again" state, never a ghost preview.
   */
  republish: () => Promise<void>;
};

/**
 * Owns the share lifecycle for a mounted room page: capture → publish
 * on success, a copy-ready failure code otherwise. The share ends on
 * stop() OR on its own (browser stop bar / track death) — both land
 * back in idle via the share's onEnded.
 */
export function useScreenShare(
  transport: ShareTransport,
  starter: (
    transport: ShareTransport,
    profile: ShareProfile,
    deps?: ScreenShareStartDeps,
  ) => Promise<ScreenShare> = startScreenShare,
): ScreenShareSession {
  const [share, setShare] = useState<ScreenShareState>({ phase: "idle" });
  const activeRef = useRef<ScreenShare | null>(null);
  const busyRef = useRef(false);

  // ROOM6: republish calls chain onto this tail — one publish
  // pipeline over the live stream at a time, restarts queue.
  const republishTailRef = useRef<Promise<void>>(Promise.resolve());

  // The in-flight start attempt (null when none). cancel() and the
  // watchdog both flip `stale` so a late settle is stopped, never
  // adopted — first settle wins, whoever settles first.
  const attemptRef = useRef<{
    stale: boolean;
    watchdog: ReturnType<typeof setTimeout>;
  } | null>(null);

  const settleAttempt = (): void => {
    const attempt = attemptRef.current;

    if (attempt) {
      attempt.stale = true;
      clearTimeout(attempt.watchdog);
    }

    attemptRef.current = null;
    busyRef.current = false;
  };

  const stop = useCallback(() => {
    // stop() is total: no share → no-op; the ended listener does the
    // state transition, so this stays side-effect-shaped.
    activeRef.current?.stop();
  }, []);

  const cancel = useCallback(() => {
    if (!busyRef.current) return;

    settleAttempt();
    setShare({ phase: "idle" });
  }, []);

  const start = useCallback(
    (profile: ShareProfile, deps?: ScreenShareStartDeps) => {
      if (busyRef.current) return;
      busyRef.current = true;

      setShare({ phase: "starting" });

      const attempt = {
        stale: false,
        watchdog: setTimeout(() => {
          if (attemptRef.current === null) return;

          settleAttempt();
          setShare({ phase: "failed", code: "capture-failed" });
        }, ATTEMPT_TIMEOUT_MS),
      };
      attemptRef.current = attempt;

      starter(transport, profile, deps)
        .then((active) => {
          const wasStale = attempt.stale;

          if (!wasStale) settleAttempt();

          // Late (cancelled/timed-out) settle: stop the capture on
          // the spot — a share nobody tracks is a ghost, not a share.
          if (wasStale) {
            active.stop();

            return;
          }

          activeRef.current = active;
          active.onEnded(() => {
            activeRef.current = null;
            busyRef.current = false;
            setShare({ phase: "idle" });
          });
          setShare({ phase: "sharing", stream: active.stream });
        })
        .catch((err: unknown) => {
          if (!attempt.stale) settleAttempt();

          const error = toShareError(err);

          // A dismissed picker isn't news — log it, land back in idle,
          // never show it as an error.
          if (error.code === "capture-cancelled") {
            console.info("screen share cancelled by user");
            setShare({ phase: "idle" });

            return;
          }

          setShare({
          phase: "failed",
          // Republish never sees a cancelled picker — no capture ran.
          code: error.code as Exclude<ShareErrorCode, "capture-cancelled">,
        });
        });
    },
    [transport, starter],
  );

  const republish = useCallback((): Promise<void> => {
    const active = activeRef.current;

    if (!active) return Promise.resolve();

    const run = republishTailRef.current
      .then(() => active.republish(transport))
      .catch((err: unknown) => {
        // The capture is already stopped by the failed republish
        // (shareClient's contract: half-published is not published) —
        // drop the dead share so nothing rides it again, surface the
        // code, and let Try again start fresh.
        activeRef.current = null;

        const error = toShareError(err);

        setShare({
          phase: "failed",
          // Republish never sees a cancelled picker — no capture ran.
          code: error.code as Exclude<ShareErrorCode, "capture-cancelled">,
        });
      });

    republishTailRef.current = run.then(
      () => undefined,
      () => undefined,
    );

    return run;
  }, [transport]);

  // Leaving the page stops the capture — never a lingering producer.
  useEffect(() => {
    return () => {
      activeRef.current?.stop();
      settleAttempt();
    };
  }, []);

  return { share, start, stop, cancel, republish };
}
