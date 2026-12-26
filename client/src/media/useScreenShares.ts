import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_SHARES_PER_PEER } from "@amphi/shared/protocol";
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

/** What a stream is a capture OF (WC2): the screen picker's output,
 *  or the camera the pre-share dialog already holds (`deps.stream`).
 *  Rides to the own tile so a screen and a camera at once read apart.
 *  Nothing on the wire says it — viewers can't tell (WC5, if ever). */
export type ShareSource = "screen" | "camera";

/** One live stream as the UI sees it: its id on the wire and the
 * capture to preview. The pipeline behind it (tracks, producers, send
 * transport) stays the hook's business — the UI only hands the id
 * back to stop it. */
export type LiveShare = {
  shareId: string;
  stream: MediaStream;
  /** Screen (the default) or camera — the own tile's label follows (WC2). */
  source: ShareSource;
  /** The app audio this stream taps, when it taps any (v7) — so the
   *  next stream's picker can grey out what's taken. A selection is
   *  a snapshot of source ids at start. */
  audio?: DesktopAudioSelection;
};

/** The failure codes a share can land — a dismissed picker is never
 * one of them (the hook returns to quiet idle instead). */
export type ShareFailureCode = Exclude<ShareErrorCode, "capture-cancelled">;

/** What the header's ONE share button should be — the button's own
 * rule over the collection (v7), in order: a start in flight (Cancel,
 * the escape hatch, always first), the cap (disabled with the limit
 * copy — the server refuses a sixth regardless, so the client says
 * so before the picker), the last failure (Try again, even beside a
 * live stream — a second start that failed is the user's to retry),
 * then idle — Start sharing, with or without a live stream (D2,
 * 2026-12-26: the button no longer says "more"; the next stream
 * is its own pre-share dialog, where a screen or a webcam is chosen). */
export type ShareControl =
  | { kind: "starting" }
  | { kind: "limit" }
  | { kind: "failed"; code: ShareFailureCode }
  | { kind: "idle" };

/** The slice of the session the UI reads: the controls' rule, the
 * failed line and the own tiles all derive from these three. */
export type ShareSessionView = Pick<
  ScreenSharesSession,
  "attempting" | "failure" | "shares"
>;

export function toShareControl(session: ShareSessionView): ShareControl {
  if (session.attempting) return { kind: "starting" };
  if (session.shares.length >= MAX_SHARES_PER_PEER) return { kind: "limit" };
  if (session.failure) return { kind: "failed", code: session.failure };

  return { kind: "idle" };
}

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
 * connected Audio Layer) — pure passthrough to the starter. Since WC2
 * it may carry a HELD stream instead: the camera the dialog previewed. */
export type ScreenShareStartDeps = {
  audio?: DesktopAudioSelection;
  bridge?: AppAudioBridge;
  /** Defaults to "screen". "camera" goes with `stream`. */
  source?: ShareSource;
  /** A stream the caller already holds — the dialog's camera preview.
   *  Published as-is through the starter's `capture` seam: nothing is
   *  captured here, no picker opens, and from the settle on the pipeline
   *  owns the tracks exactly like a screen capture's (stop, a failed
   *  publish, a terminal room end all put them down). */
  stream?: MediaStream;
};

export type ScreenSharesSession = {
  /** Live streams in start order — each owns its pipeline. */
  shares: readonly LiveShare[];
  /** A start is in flight. ONE at a time: a second click is ignored
   * until this one settles (the picker is modal anyway). */
  attempting: boolean;
  /** The last failed attempt's code — the red line + Try again. It
   * outlives a stream stopping and clears only when the next attempt
   * begins. Null after a dismissed picker (never news). */
  failure: ShareFailureCode | null;
  /**
   * Captures and publishes the screen at a profile; allowed while
   * other streams are live, ignored while a start is in flight. The
   * deps ride through to the starter (per-app audio choice — 5c —
   * and the bridge it came from).
   */
  start: (profile: ShareProfile, deps?: ScreenShareStartDeps) => void;
  /** Stops one live stream by id; a gone id is a no-op. */
  stop: (shareId: string) => void;
  /** Stops every live stream. */
  stopAll: () => void;
  /**
   * Abandons a start that hasn't settled: idle immediately, and a
   * late-arriving capture is stopped rather than adopted. Never
   * touches the live streams.
   */
  cancel: () => void;
  /**
   * ROOM6: re-publish every live capture under a fresh server
   * identity (a restart is a fresh join). The streams go one at a
   * time, in start order — one publish pipeline at a time; a share
   * that fails is stopped and lands `failure` while its siblings still
   * get their turn (the honest "Try again" state, never a ghost
   * preview). Serialized: back-to-back calls (a double restart, say)
   * queue. No-op with nothing live.
   */
  republish: () => Promise<void>;
};

/**
 * Owns the share lifecycles for a mounted room page: capture →
 * publish on success, a copy-ready failure code otherwise. Several
 * streams may be live at once (v7), each with its own pipeline; a
 * stream ends on stop(shareId) OR on its own (browser stop bar /
 * track death) — both leave through the pipeline's onEnded, the one
 * place a share goes. Page leave stops everything.
 */
export function useScreenShares(
  transport: ShareTransport,
  starter: (
    transport: ShareTransport,
    profile: ShareProfile,
    deps?: ScreenShareStartDeps,
  ) => Promise<ScreenShare> = startScreenShare,
): ScreenSharesSession {
  const [shares, setShares] = useState<LiveShare[]>([]);
  const [attempting, setAttempting] = useState(false);
  const [failure, setFailure] = useState<ShareFailureCode | null>(null);

  // shareId → pipeline: the source of truth for what is live. The
  // `shares` array mirrors it for render, in start order.
  const liveRef = useRef(new Map<string, ScreenShare>());

  // ROOM6: republish calls chain onto this tail — one publish
  // pipeline at a time over the live streams, restarts queue.
  const republishTailRef = useRef<Promise<void>>(Promise.resolve());

  // The in-flight start attempt (null when none). cancel() and the
  // watchdog both flip `stale` so a late settle is dropped, never
  // adopted — first settle wins, whoever settles first.
  const attemptRef = useRef<{
    stale: boolean;
    watchdog: ReturnType<typeof setTimeout>;
  } | null>(null);

  // The ref half of settling an attempt: mark it stale, stop its
  // watchdog, forget it. It reads the ref when CALLED — the unmount
  // cleanup needs the latest attempt, not the one at effect setup.
  const releaseAttempt = useCallback((): void => {
    const attempt = attemptRef.current;

    if (attempt) {
      attempt.stale = true;
      clearTimeout(attempt.watchdog);
    }

    attemptRef.current = null;
  }, []);

  const settleAttempt = useCallback((): void => {
    releaseAttempt();
    setAttempting(false);
  }, [releaseAttempt]);

  // A stream's end — stop(), stopAll(), the browser's stop bar, a
  // dead track, a failed republish — all arrive through onEnded, so
  // this is the one place a share leaves.
  const retire = useCallback((shareId: string): void => {
    liveRef.current.delete(shareId);
    setShares((current) =>
      current.filter((share) => share.shareId !== shareId),
    );
  }, []);

  const start = useCallback(
    (profile: ShareProfile, deps?: ScreenShareStartDeps) => {
      if (attemptRef.current) return;

      setFailure(null);
      setAttempting(true);

      const attempt = {
        stale: false,
        watchdog: setTimeout(() => {
          if (attemptRef.current !== attempt) return;

          settleAttempt();
          setFailure("capture-failed");
        }, ATTEMPT_TIMEOUT_MS),
      };
      attemptRef.current = attempt;

      // A held stream (the dialog's camera, WC2) enters as an
      // already-settled capture: the starter's `capture` seam is the
      // one door a stream comes in by, and no picker opens for it.
      const held = deps?.stream;
      const capture =
        held && deps ? { capture: () => Promise.resolve(held) } : undefined;

      starter(transport, profile, capture ? { ...deps, ...capture } : deps)
        .then((active) => {
          const wasStale = attempt.stale;

          if (!wasStale) settleAttempt();

          // Late (cancelled/timed-out) settle: stop the capture on
          // the spot — a share nobody tracks is a ghost, not a share.
          if (wasStale) {
            active.stop();

            return;
          }

          liveRef.current.set(active.shareId, active);
          active.onEnded(() => retire(active.shareId));
          setShares((current) => [
            ...current,
            {
              shareId: active.shareId,
              stream: active.stream,
              source: deps?.source ?? "screen",
              audio: deps?.audio,
            },
          ]);
        })
        .catch((err: unknown) => {
          // A stale attempt's settle is dropped whole: the success
          // path stops its capture above, and a failure here is not
          // news — cancel() or the watchdog already said the last
          // word, and the live streams must not read about it.
          if (attempt.stale) return;

          settleAttempt();

          const error = toShareError(err);

          // A dismissed picker isn't news — log it and carry on;
          // whatever was live stays live, untouched.
          if (error.code === "capture-cancelled") {
            console.info("screen share cancelled by user");

            return;
          }

          setFailure(error.code as ShareFailureCode);
        });
    },
    [transport, starter, retire, settleAttempt],
  );

  const stop = useCallback((shareId: string): void => {
    // stop() is total: a gone id → no-op; the ended listener does the
    // state transition, so this stays side-effect-shaped.
    liveRef.current.get(shareId)?.stop();
  }, []);

  const stopAll = useCallback((): void => {
    // Copy first: each stop() retires its own entry on the way out.
    for (const active of [...liveRef.current.values()]) active.stop();
  }, []);

  const cancel = useCallback((): void => {
    if (!attemptRef.current) return;

    settleAttempt();
  }, [settleAttempt]);

  const republish = useCallback((): Promise<void> => {
    const run = republishTailRef.current.then(async () => {
      let code: ShareFailureCode | null = null;

      // Whatever is live when its turn comes, in start order. A dead
      // share's republish is a no-op by its own contract.
      for (const active of [...liveRef.current.values()]) {
        try {
          await active.republish(transport);
        } catch (err: unknown) {
          // Half-published is not published: the capture is already
          // stopped by the failed republish (shareClient's contract)
          // — stop() again is the idempotent guarantee — and the
          // stream left through onEnded. Land the first code; the
          // siblings still get their turn.
          active.stop();
          code ??= toShareError(err).code as ShareFailureCode;
        }
      }

      if (code !== null) setFailure(code);
    });

    republishTailRef.current = run.then(
      () => undefined,
      () => undefined,
    );

    return run;
  }, [transport]);

  // Leaving the page stops every capture — never a lingering producer
  // — and abandons any attempt in flight.
  useEffect(() => {
    return () => {
      stopAll();
      releaseAttempt();
    };
  }, [stopAll, releaseAttempt]);

  return {
    shares,
    attempting,
    failure,
    start,
    stop,
    stopAll,
    cancel,
    republish,
  };
}
