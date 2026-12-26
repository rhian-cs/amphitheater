import { useCallback, useEffect, useRef, useState } from "react";
import {
  CameraCaptureError,
  captureCamera,
  type CameraCapture,
  type CameraCaptureErrorCode,
} from "./cameraCapture";

/**
 * Who holds the camera before a share exists (WC1): the pre-share
 * dialog's webcam tab. `request()` runs from a click — never an
 * effect (the gesture must be live, and StrictMode double-runs
 * effects) — and the camera is on exactly while the tab shows:
 * `release()` on every exit and the unmount cleanup, UNLESS the
 * stream was `take()`n, i.e. handed to the share pipeline, which owns
 * it from then on exactly as it owns a screen capture.
 */

export type CameraPreviewStatus =
  "idle" | "requesting" | "ready" | CameraCaptureErrorCode;

export type CameraPreview = {
  /** The live stream — non-null only while "ready". */
  stream: MediaStream | null;
  status: CameraPreviewStatus;
  /**
   * Asks for the camera; `capture()` runs synchronously inside the
   * call. A no-op while a request is in flight (one prompt at a
   * time); after a refusal or an ended track it is the Try again; it
   * replaces whatever was held.
   */
  request: () => void;
  /**
   * Stops the held tracks and returns to idle. A request in flight is
   * abandoned: its stream is stopped when it arrives, never adopted.
   */
  release: () => void;
  /**
   * Hands the live stream to the caller and forgets it WITHOUT
   * stopping it — null unless "ready". After a take, release and the
   * unmount cleanup leave the tracks alone: the pipeline owns them.
   */
  take: () => MediaStream | null;
};

type Preview = Pick<CameraPreview, "stream" | "status">;

const IDLE: Preview = { status: "idle", stream: null };

type Held = { stream: MediaStream; onEnded: () => void };

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

export function useCameraPreview(
  capture: CameraCapture = captureCamera,
): CameraPreview {
  const [preview, setPreview] = useState<Preview>(IDLE);

  // Bumped by every release, unmount and re-request. A capture that
  // settles for an older generation is stopped on the spot, never
  // adopted — useScreenShares' rule: a stream nobody tracks is a
  // ghost, and here it would leave the camera light on.
  const generationRef = useRef(0);
  // The generation with a prompt or capture in flight, or null.
  const pendingRef = useRef<number | null>(null);
  // What "ready" holds, or null. `take()` clears it without stopping.
  const heldRef = useRef<Held | null>(null);

  // Let everything go: the generation moves on (a pending capture is
  // abandoned), the held stream's listener comes off and its tracks
  // stop. The ref half — no state here, so the unmount cleanup reuses it.
  const putDown = useCallback((): void => {
    generationRef.current += 1;
    pendingRef.current = null;

    const held = heldRef.current;
    heldRef.current = null;

    if (held) {
      for (const track of held.stream.getTracks()) {
        track.removeEventListener("ended", held.onEnded);
      }

      stopTracks(held.stream);
    }
  }, []);

  const release = useCallback((): void => {
    putDown();
    setPreview(IDLE);
  }, [putDown]);

  const request = useCallback((): void => {
    if (pendingRef.current !== null) return;

    putDown();
    const generation = generationRef.current;
    pendingRef.current = generation;
    setPreview({ status: "requesting", stream: null });

    capture().then(
      (stream) => {
        // Released, unmounted or superseded while the prompt sat.
        if (generationRef.current !== generation) {
          stopTracks(stream);
          return;
        }

        pendingRef.current = null;

        // The browser's own stop (its camera indicator) or an
        // unplugged camera. The line says so; never a re-request on
        // our own — the user may have meant to stop.
        const onEnded = (): void => {
          putDown();
          setPreview({ status: "failed", stream: null });
        };

        for (const track of stream.getTracks()) {
          track.addEventListener("ended", onEnded);
        }

        heldRef.current = { stream, onEnded };
        setPreview({ status: "ready", stream });
      },
      (err: unknown) => {
        // An abandoned request's refusal is not news either.
        if (generationRef.current !== generation) return;

        pendingRef.current = null;

        if (!(err instanceof CameraCaptureError)) {
          // The capture is typed to throw CameraCaptureError — this
          // is a wiring bug; the honest generic line still shows.
          console.error("unexpected camera capture failure", err);
        }

        setPreview({
          status: err instanceof CameraCaptureError ? err.code : "failed",
          stream: null,
        });
      },
    );
  }, [capture, putDown]);

  const take = useCallback((): MediaStream | null => {
    const held = heldRef.current;

    if (!held) return null;

    // Ownership moves: our listener comes off (the pipeline adds its
    // own) and nothing stops.
    for (const track of held.stream.getTracks()) {
      track.removeEventListener("ended", held.onEnded);
    }

    heldRef.current = null;
    return held.stream;
  }, []);

  // Unmount — the dialog closed, the page was left: the camera goes
  // off, unless the stream was taken. StrictMode's simulated unmount
  // lands here with nothing held (a request needs a click first).
  useEffect(() => putDown, [putDown]);

  return { ...preview, request, release, take };
}
