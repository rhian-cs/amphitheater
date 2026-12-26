// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CAMERA_PROFILE,
  CameraCaptureError,
  captureCamera,
  toCameraErrorCode,
} from "./cameraCapture";
import { SHARE_PROFILES } from "./shareProfile";

class FakeTrack extends EventTarget {
  readonly kind: string;
  readonly readyState: string;
  stopped = false;

  constructor(kind: string, readyState = "live") {
    super();
    this.kind = kind;
    this.readyState = readyState;
  }

  stop(): void {
    this.stopped = true;
  }
}

function fakeStream(...tracks: FakeTrack[]): MediaStream {
  return {
    getTracks: () => [...tracks],
    getVideoTracks: () => tracks.filter((track) => track.kind === "video"),
  } as unknown as MediaStream;
}

let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  getUserMedia = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia },
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("captureCamera", () => {
  it("asks for video only — never a microphone (rule 9)", async () => {
    const track = new FakeTrack("video");
    getUserMedia.mockResolvedValue(fakeStream(track));

    await captureCamera();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledWith({
      video: SHARE_PROFILES["720p30"].capture,
      audio: false,
    });
  });

  it("rides the table's own 720p30 preset", () => {
    expect(CAMERA_PROFILE).toBe(SHARE_PROFILES["720p30"]);
    expect(CAMERA_PROFILE.capture).toEqual({
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30 },
    });
    expect(CAMERA_PROFILE.maxBitrate).toBe(1_200_000);
  });

  it("hands back the stream untouched when a live video track arrives", async () => {
    const track = new FakeTrack("video");
    const stream = fakeStream(track);
    getUserMedia.mockResolvedValue(stream);

    expect(await captureCamera()).toBe(stream);
    expect(track.stopped).toBe(false);
  });

  it.each([
    ["an ended video track", [new FakeTrack("video", "ended")]],
    ["no tracks at all", []],
    ["an audio track only", [new FakeTrack("audio")]],
  ])("puts down a stream with %s and fails", async (_label, tracks) => {
    getUserMedia.mockResolvedValue(fakeStream(...tracks));

    await expect(captureCamera()).rejects.toMatchObject({ code: "failed" });

    for (const track of tracks) expect(track.stopped).toBe(true);
  });

  it("is unsupported with no getUserMedia — and never calls one", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: undefined,
      configurable: true,
      writable: true,
    });

    await expect(captureCamera()).rejects.toMatchObject({
      code: "unsupported",
    });
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("calls getUserMedia before its first await — a click's gesture is still live", () => {
    let called = false;
    getUserMedia.mockImplementation(() => {
      called = true;
      return new Promise<MediaStream>(() => {});
    });

    void captureCamera();

    expect(called).toBe(true);
  });

  it.each([
    ["NotAllowedError", "denied"],
    ["PermissionDeniedError", "denied"],
    ["NotFoundError", "no-camera"],
    ["DevicesNotFoundError", "no-camera"],
    ["NotReadableError", "failed"],
    ["TrackStartError", "failed"],
    ["OverconstrainedError", "failed"],
  ])("maps %s honestly to %s", async (name, code) => {
    getUserMedia.mockRejectedValue(new DOMException("no", name));

    const failure = await captureCamera().catch((err: unknown) => err);

    expect(failure).toBeInstanceOf(CameraCaptureError);
    expect(failure).toMatchObject({ code });
  });

  it("a rejection that is no DOMException is an honest failed", async () => {
    getUserMedia.mockRejectedValue(new Error("boom"));

    await expect(captureCamera()).rejects.toMatchObject({ code: "failed" });
  });
});

describe("toCameraErrorCode", () => {
  it("reads the name off anything shaped like a DOMException", () => {
    expect(toCameraErrorCode({ name: "NotAllowedError" })).toBe("denied");
    expect(toCameraErrorCode(undefined)).toBe("failed");
    expect(toCameraErrorCode("NotAllowedError")).toBe("failed");
  });

  it.each(["toString", "constructor", "__proto__", "hasOwnProperty"])(
    "never mistakes %s for a known name",
    (name) => {
      expect(toCameraErrorCode({ name })).toBe("failed");
    },
  );
});
