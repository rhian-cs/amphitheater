import { describe, expect, it, vi } from "vitest";
import { installAudioBridge } from "../src/audioBridge.js";
import type { AppAudio } from "../src/relay/appAudio.js";
import type { DesktopAudioSelection } from "@amphi/shared/desktop";
import type { IpcMainLike, WebContentsLike } from "../src/audioBridge.js";

/** Fake ipcMain: records the one listener per channel. */
function fakeIpc() {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const listeners = new Map<string, (...args: unknown[]) => void>();
  const ipc: IpcMainLike = {
    handle: (channel, listener) => {
      handlers.set(channel, listener as never);
    },
    on: (channel, listener) => {
      listeners.set(channel, listener);
    },
  };
  return {
    ipc,
    invoke: (channel: string) => handlers.get(channel)?.({}),
    emit: (channel: string, arg?: unknown) => listeners.get(channel)?.({}, arg),
  };
}

/** The AppAudio surface the bridge touches, as spies. */
function fakeAppAudio() {
  const groupCbs = new Set<(groups: unknown[]) => void>();
  const dataCbs = new Set<(frame: unknown) => void>();
  return {
    audio: {
      getGroups: vi.fn(() => [{ pid: 1, name: "firefox", sourceIds: ["8"] }]),
      setSelection: vi.fn(),
      onGroups: (cb: (groups: unknown[]) => void) => {
        groupCbs.add(cb);
        return () => groupCbs.delete(cb);
      },
      onData: (cb: (frame: unknown) => void) => {
        dataCbs.add(cb);
        return () => dataCbs.delete(cb);
      },
    } as unknown as AppAudio,
    emitGroups: (groups: unknown[]) => {
      for (const cb of groupCbs) cb(groups);
    },
    emitData: (frame: unknown) => {
      for (const cb of dataCbs) cb(frame);
    },
  };
}

function fakeWindow(destroyed = false) {
  const send = vi.fn();
  return {
    send,
    window: {
      isDestroyed: () => destroyed,
      webContents: { send } as unknown as WebContentsLike,
    },
  };
}

describe("installAudioBridge", () => {
  it("serves app groups on amphi:get-audio-apps", () => {
    const { ipc, invoke } = fakeIpc();
    const { audio } = fakeAppAudio();
    installAudioBridge({
      appAudio: audio,
      ipcMain: ipc,
      getWindow: () => null,
    });

    expect(invoke("amphi:get-audio-apps")).toEqual([
      { pid: 1, name: "firefox", sourceIds: ["8"] },
    ]);
  });

  it("refresh re-enumerates and returns the (fresh-pushed) groups", () => {
    const { ipc, invoke } = fakeIpc();
    const fake = {
      audio: {
        getGroups: vi.fn(() => []),
        setSelection: vi.fn(),
        refresh: vi.fn(() => {}),
        onGroups: () => () => {},
        onData: () => () => {},
      } as unknown as AppAudio,
    };
    installAudioBridge({
      appAudio: fake.audio,
      ipcMain: ipc,
      getWindow: () => null,
    });

    expect(invoke("amphi:refresh-audio-apps")).toEqual([]);
    expect(fake.audio.refresh).toHaveBeenCalledTimes(1);
  });

  it("audio-start taps the selection and gates frames on sharing", () => {
    const { ipc, emit } = fakeIpc();
    const { audio, emitData } = fakeAppAudio();
    const { send, window } = fakeWindow();
    const selection: DesktopAudioSelection = { mode: "ids", ids: ["8"] };
    installAudioBridge({
      appAudio: audio,
      ipcMain: ipc,
      getWindow: () => window,
    });

    // Before any share: groups push, frames do not.
    emitData({
      sourceId: "8",
      samples: new Float32Array(4),
      channels: 2,
      sampleRate: 48000,
    });
    expect(send).not.toHaveBeenCalled();

    emit("amphi:audio-start", selection);
    expect(audio.setSelection).toHaveBeenCalledWith(selection);

    emitData({
      sourceId: "8",
      samples: new Float32Array(4),
      channels: 2,
      sampleRate: 48000,
    });
    expect(send).toHaveBeenCalledWith("amphi:audio-frame", {
      sourceId: "8",
      samples: expect.any(Float32Array),
      channels: 2,
      sampleRate: 48000,
    });

    emit("amphi:audio-stop");
    expect(audio.setSelection).toHaveBeenLastCalledWith({ mode: "none" });
    send.mockClear();
    emitData({
      sourceId: "8",
      samples: new Float32Array(4),
      channels: 2,
      sampleRate: 48000,
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("pushes group changes to the live window only", () => {
    const { ipc } = fakeIpc();
    const { audio, emitGroups } = fakeAppAudio();
    const { send, window } = fakeWindow();
    installAudioBridge({
      appAudio: audio,
      ipcMain: ipc,
      getWindow: () => window,
    });

    emitGroups([{ pid: 2, name: "Spotify", sourceIds: ["9"] }]);
    expect(send).toHaveBeenCalledWith("amphi:audio-apps", [
      { pid: 2, name: "Spotify", sourceIds: ["9"] },
    ]);
  });

  it("drops pushes when the window is gone or destroyed", () => {
    const { ipc, emit } = fakeIpc();
    const { audio, emitGroups, emitData } = fakeAppAudio();
    installAudioBridge({
      appAudio: audio,
      ipcMain: ipc,
      getWindow: () => null,
    });

    expect(() => {
      emitGroups([]);
      emit("amphi:audio-start", { mode: "all" });
      emitData({
        sourceId: "8",
        samples: new Float32Array(1),
        channels: 1,
        sampleRate: 48000,
      });
    }).not.toThrow();

    // The destroyed-window case: sharing is on, so only the guard
    // stands between a frame and a use-after-free.
    const destroyed = fakeWindow(true);
    const second = fakeIpc();
    installAudioBridge({
      appAudio: audio,
      ipcMain: second.ipc,
      getWindow: () => destroyed.window,
    });
    second.emit("amphi:audio-start", { mode: "all" });
    emitData({
      sourceId: "8",
      samples: new Float32Array(1),
      channels: 1,
      sampleRate: 48000,
    });
    expect(destroyed.send).not.toHaveBeenCalled();
  });
});
