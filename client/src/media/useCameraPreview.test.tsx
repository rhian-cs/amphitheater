// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CameraCaptureError } from "./cameraCapture";
import { useCameraPreview } from "./useCameraPreview";

class FakeTrack extends EventTarget {
  stopped = false;

  stop(): void {
    this.stopped = true;
  }

  /** The browser's own stop — fires `ended` without going through stop(). */
  end(): void {
    this.dispatchEvent(new Event("ended"));
  }
}

function fakeStream(): { stream: MediaStream; track: FakeTrack } {
  const track = new FakeTrack();

  return {
    track,
    stream: { getTracks: () => [track] } as unknown as MediaStream,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

/** Lets a settled (or rejected) capture land, with React's updates flushed. */
const settle = (): Promise<void> =>
  act(async () => {
    await new Promise<void>((done) => setTimeout(done, 0));
  });

async function readyHook() {
  const { stream, track } = fakeStream();
  const capture = vi.fn(async () => stream);
  const hook = renderHook(() => useCameraPreview(capture));

  act(() => hook.result.current.request());
  await settle();

  return { ...hook, capture, stream, track };
}

describe("useCameraPreview", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("idles until asked, then walks requesting → ready with the stream", async () => {
    const { stream } = fakeStream();
    const capture = vi.fn(async () => stream);
    const { result } = renderHook(() => useCameraPreview(capture));

    expect(result.current.status).toBe("idle");
    expect(result.current.stream).toBeNull();
    expect(capture).not.toHaveBeenCalled();

    act(() => result.current.request());

    expect(capture).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("requesting");
    expect(result.current.stream).toBeNull();

    await settle();

    expect(result.current.status).toBe("ready");
    expect(result.current.stream).toBe(stream);
  });

  it("runs the capture synchronously inside request — a click's gesture is live", () => {
    let called = false;
    const { result } = renderHook(() =>
      useCameraPreview(() => {
        called = true;
        return new Promise<MediaStream>(() => {});
      }),
    );

    act(() => result.current.request());

    expect(called).toBe(true);
  });

  it("ignores a second request while one is in flight — one prompt at a time", async () => {
    const pending = deferred<MediaStream>();
    const capture = vi.fn(() => pending.promise);
    const { result } = renderHook(() => useCameraPreview(capture));

    act(() => {
      result.current.request();
      result.current.request();
    });

    expect(capture).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe("requesting");

    await act(async () => {
      pending.resolve(fakeStream().stream);
    });

    expect(result.current.status).toBe("ready");
  });

  it("release stops the held tracks and returns to idle", async () => {
    const { result, track } = await readyHook();

    act(() => result.current.release());

    expect(track.stopped).toBe(true);
    expect(result.current.status).toBe("idle");
    expect(result.current.stream).toBeNull();
  });

  it("release takes the ended listener off — a stopped track's end is not news", async () => {
    const { result, track } = await readyHook();

    act(() => result.current.release());
    act(() => track.end());

    expect(result.current.status).toBe("idle");
  });

  it("release abandons a request in flight: the late stream is stopped, never adopted", async () => {
    const pending = deferred<MediaStream>();
    const capture = vi.fn(() => pending.promise);
    const { result } = renderHook(() => useCameraPreview(capture));

    act(() => result.current.request());
    act(() => result.current.release());

    expect(result.current.status).toBe("idle");

    const { stream, track } = fakeStream();
    await act(async () => {
      pending.resolve(stream);
    });

    expect(track.stopped).toBe(true);
    expect(result.current.status).toBe("idle");
    expect(result.current.stream).toBeNull();
  });

  it("a request after release is a fresh one — the tab, back and forth", async () => {
    const pending = deferred<MediaStream>();
    const capture = vi.fn(() => pending.promise);
    const { result } = renderHook(() => useCameraPreview(capture));

    act(() => result.current.request());
    act(() => result.current.release());
    act(() => result.current.request());

    expect(capture).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("requesting");
  });

  it("a late refusal after release is not news either", async () => {
    const pending = deferred<MediaStream>();
    const capture = vi.fn(() => pending.promise);
    const { result } = renderHook(() => useCameraPreview(capture));

    act(() => result.current.request());
    act(() => result.current.release());
    await act(async () => {
      pending.reject(new CameraCaptureError("denied"));
    });

    expect(result.current.status).toBe("idle");
  });

  it("take hands the live stream over without stopping it — and leaves it alone after", async () => {
    const { result, unmount, stream, track } = await readyHook();
    let taken: MediaStream | null = null;

    act(() => {
      taken = result.current.take();
    });

    expect(taken).toBe(stream);
    expect(track.stopped).toBe(false);

    // The dialog closes right after: release, then the unmount cleanup.
    act(() => result.current.release());
    act(() => unmount());

    expect(track.stopped).toBe(false);
  });

  it("take is null unless ready", async () => {
    const pending = deferred<MediaStream>();
    const capture = vi.fn(() => pending.promise);
    const { result } = renderHook(() => useCameraPreview(capture));

    act(() => result.current.take());

    expect(result.current.take()).toBeNull();

    act(() => result.current.request());

    expect(result.current.take()).toBeNull();

    await act(async () => {
      pending.reject(new CameraCaptureError("denied"));
    });

    expect(result.current.take()).toBeNull();
  });

  it("unmount stops the held tracks — the camera light goes off with the dialog", async () => {
    const { unmount, track } = await readyHook();

    act(() => unmount());

    expect(track.stopped).toBe(true);
  });

  it("unmount abandons a request in flight: the late stream is stopped on arrival", async () => {
    const pending = deferred<MediaStream>();
    const capture = vi.fn(() => pending.promise);
    const { result, unmount } = renderHook(() => useCameraPreview(capture));

    act(() => result.current.request());
    act(() => unmount());

    const { stream, track } = fakeStream();
    await act(async () => {
      pending.resolve(stream);
    });

    expect(track.stopped).toBe(true);
  });

  it.each(["denied", "no-camera", "failed", "unsupported"] as const)(
    "lands a %s refusal as the tab's status, stream gone",
    async (code) => {
      const capture = vi.fn().mockRejectedValue(new CameraCaptureError(code));
      const { result } = renderHook(() => useCameraPreview(capture));

      act(() => result.current.request());
      await settle();

      expect(result.current.status).toBe(code);
      expect(result.current.stream).toBeNull();
    },
  );

  it("an unknown failure is an honest failed — and is logged as the bug it is", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const capture = vi.fn().mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() => useCameraPreview(capture));

    act(() => result.current.request());
    await settle();

    expect(result.current.status).toBe("failed");
    expect(error).toHaveBeenCalledWith(
      "unexpected camera capture failure",
      expect.any(Error),
    );
  });

  it("Try again: a request after a refusal asks the camera again", async () => {
    const { stream } = fakeStream();
    const capture = vi
      .fn()
      .mockRejectedValueOnce(new CameraCaptureError("denied"))
      .mockResolvedValue(stream);
    const { result } = renderHook(() => useCameraPreview(capture));

    act(() => result.current.request());
    await settle();
    act(() => result.current.request());
    await settle();

    expect(capture).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("ready");
    expect(result.current.stream).toBe(stream);
  });

  it("an ended track while ready is failed — never an automatic re-request", async () => {
    const { result, capture, track } = await readyHook();

    act(() => track.end());

    expect(result.current.status).toBe("failed");
    expect(result.current.stream).toBeNull();
    expect(capture).toHaveBeenCalledTimes(1);
  });
});
