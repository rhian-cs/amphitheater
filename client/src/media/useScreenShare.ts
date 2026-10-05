import { useCallback, useEffect, useRef, useState } from "react";
import type { DesktopAudioSelection } from "@amphi/shared/desktop";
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

export type ScreenShareSession = {
  share: ScreenShareState;
  /**
   * Captures and publishes the screen at a profile; no-op unless
   * idle. The deps ride through to the starter (per-app audio
   * choice in the desktop shell — 5c).
   */
  start: (
    profile: ShareProfile,
    deps?: { audio?: DesktopAudioSelection },
  ) => void;
  /** Stops the live share (idle again once the teardown settles). */
  stop: () => void;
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
    deps?: { audio?: DesktopAudioSelection },
  ) => Promise<ScreenShare> = startScreenShare,
): ScreenShareSession {
  const [share, setShare] = useState<ScreenShareState>({ phase: "idle" });
  const activeRef = useRef<ScreenShare | null>(null);
  const busyRef = useRef(false);

  const stop = useCallback(() => {
    // stop() is total: no share → no-op; the ended listener does the
    // state transition, so this stays side-effect-shaped.
    activeRef.current?.stop();
  }, []);

  const start = useCallback(
    (profile: ShareProfile, deps?: { audio?: DesktopAudioSelection }) => {
      if (busyRef.current) return;
      busyRef.current = true;

      setShare({ phase: "starting" });

      starter(transport, profile, deps)
        .then((active) => {
          activeRef.current = active;
          active.onEnded(() => {
            activeRef.current = null;
            busyRef.current = false;
            setShare({ phase: "idle" });
          });
          setShare({ phase: "sharing", stream: active.stream });
        })
        .catch((err: unknown) => {
          busyRef.current = false;

          const error = toShareError(err);

          // A dismissed picker isn't news — log it, land back in idle,
          // never show it as an error.
          if (error.code === "capture-cancelled") {
            console.info("screen share cancelled by user");
            setShare({ phase: "idle" });

            return;
          }

          setShare({ phase: "failed", code: error.code });
        });
    },
    [transport, starter],
  );

  // Leaving the page stops the capture — never a lingering producer.
  useEffect(() => {
    return () => {
      activeRef.current?.stop();
    };
  }, []);

  return { share, start, stop };
}
