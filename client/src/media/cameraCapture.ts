import { SHARE_PROFILES, type ShareProfile } from "./shareProfile";

/**
 * The camera capture (WC1): the client's ONE `getUserMedia` call —
 * and it is VIDEO ONLY, `audio: false`, always. The microphone hard
 * limit (AGENTS rule 9) never said "no camera"; it says "no mic", and
 * a webcam share keeps it: this asks for picture, never for sound.
 * `cameraCapture.test`'s first test pins the constraints.
 *
 * Unlike the screen picker, a camera refusal is news to the tab that
 * asked for it — so every failure is a typed `CameraCaptureError`
 * with a copy-ready code, and the tab decides what it means. It is
 * never `capture-cancelled`: the picker IS the screen share's action,
 * but here the user already asked.
 */

/**
 * The webcam rides the 720p30 preset — a face needs neither 1440p nor
 * 60 fps, and 1.2 Mbps keeps several streams affordable on one
 * upload. One table, like the screen presets; tune it here alone.
 */
export const CAMERA_PROFILE: ShareProfile = SHARE_PROFILES["720p30"];

/**
 * Why the camera didn't start. `denied`: the prompt dismissed or
 * blocked — also what a Permissions-Policy block throws (Chrome goes
 * on failing instantly after an explicit Block, so the copy must point
 * at the site settings). `no-camera`: no device. `failed`: everything
 * else — in use by another app, a hardware error, a stream with no
 * live video track. `unsupported`: no `getUserMedia` at all (an
 * insecure context, headless Chromium).
 */
export type CameraCaptureErrorCode =
  "denied" | "no-camera" | "failed" | "unsupported";

export class CameraCaptureError extends Error {
  readonly code: CameraCaptureErrorCode;

  constructor(code: CameraCaptureErrorCode) {
    super(`camera capture failed: ${code}`);
    this.code = code;
  }
}

/** Injectable like `shareClient`'s `capture` — tests never touch a
 * real camera. */
export type CameraCapture = () => Promise<MediaStream>;

/** The pre-spec names Firefox threw; matched by `name`, since a
 * DOMException from another realm fails `instanceof`. */
const CODE_BY_NAME: Readonly<Record<string, CameraCaptureErrorCode>> = {
  NotAllowedError: "denied",
  PermissionDeniedError: "denied",
  NotFoundError: "no-camera",
  DevicesNotFoundError: "no-camera",
};

/** Any rejection → a code; an unknown one is an honest `failed`. */
export function toCameraErrorCode(err: unknown): CameraCaptureErrorCode {
  const name =
    typeof err === "object" && err !== null && "name" in err
      ? String(err.name)
      : undefined;

  // hasOwn, never a bare lookup: a rejection named "toString" is a
  // failure, not a prototype method.
  return name !== undefined && Object.hasOwn(CODE_BY_NAME, name)
    ? CODE_BY_NAME[name]
    : "failed";
}

/**
 * The capture: `getUserMedia({ video: CAMERA_PROFILE.capture,
 * audio: false })`.
 *
 * The `getUserMedia` call happens BEFORE the first await, so a caller
 * inside a click handler still has its gesture live (Safari has asked
 * for one; Chrome and Firefox don't mind). Call it as such — never
 * from an effect: StrictMode double-runs those, and a prompt is not a
 * thing to show twice.
 */
export const captureCamera: CameraCapture = async () => {
  const media = navigator.mediaDevices;

  if (!media?.getUserMedia) throw new CameraCaptureError("unsupported");

  let stream: MediaStream;

  try {
    stream = await media.getUserMedia({
      video: CAMERA_PROFILE.capture,
      audio: false,
    });
  } catch (err) {
    throw new CameraCaptureError(toCameraErrorCode(err));
  }

  // A stream with no live video track is not a camera. Put its tracks
  // down before saying so — the light must not stay on for nothing.
  if (!stream.getVideoTracks().some((track) => track.readyState === "live")) {
    for (const track of stream.getTracks()) track.stop();

    throw new CameraCaptureError("failed");
  }

  return stream;
};
