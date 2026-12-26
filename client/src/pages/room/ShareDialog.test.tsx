// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAMERA_PROFILE } from "../../media/cameraCapture";
import { ShareDialog } from "./ShareDialog";
import type { LayerConnectProps } from "./LayerConnect";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";
import { stubJsdomDialog } from "../../testing/jsdomDialog";
import "../../i18n"; // initializes i18next for useTranslation

// jsdom implements neither showModal nor close on <dialog>.
stubJsdomDialog();

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const ON_CONFIRM = vi.fn();
const ON_CANCEL = vi.fn();

function renderDialog(
  audio?: ShareAudioPickerProps,
  layer?: LayerConnectProps,
): void {
  render(
    <ShareDialog
      profileId="1080p30"
      onProfileChange={vi.fn()}
      audio={audio}
      layer={layer}
      onConfirm={ON_CONFIRM}
      onCancel={ON_CANCEL}
    />,
  );
}

function layerOffer(
  overrides: Partial<LayerConnectProps> = {},
): LayerConnectProps {
  return {
    state: "idle",
    permission: "unknown",
    onConnect: vi.fn(),
    onLaunch: vi.fn(),
    canLaunch: false,
    ...overrides,
  };
}

function desktopAudio(overrides: Partial<ShareAudioPickerProps> = {}) {
  return {
    apps: [{ pid: 1, name: "firefox", sourceIds: ["1"] }],
    picked: [],
    onToggleApp: vi.fn(),
    onRefresh: vi.fn(),
    ...overrides,
  } satisfies ShareAudioPickerProps;
}

describe("ShareDialog layer section", () => {
  it("offers a way out while connecting", () => {
    const onDisconnect = vi.fn();

    renderDialog(undefined, layerOffer({ state: "connecting", onDisconnect }));

    fireEvent.click(screen.getByRole("button", { name: "Stop connecting" }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    // The dialog's own cancel is a different button — untouched here.
    expect(ON_CANCEL).not.toHaveBeenCalled();
  });

  it("tells the user to accept the pending local-network prompt", () => {
    // Chrome (and Firefox 150+) reports a queryable "prompt"…
    renderDialog(
      undefined,
      layerOffer({ state: "probing", permission: "prompt" }),
    );

    expect(
      screen.getByText(/accept the prompt to connect the Audio Layer/u),
    ).toBeDefined();

    cleanup();
    // …and Firefox 147–149 prompts with no queryable permission —
    // "unsupported" must carry the same instruction.
    renderDialog(
      undefined,
      layerOffer({ state: "probing", permission: "unsupported" }),
    );

    expect(
      screen.getByText(/accept the prompt to connect the Audio Layer/u),
    ).toBeDefined();
    expect(
      screen.queryByRole("button", {
        name: "Connect to the Desktop Audio Layer",
      }),
    ).toBeNull();
  });

  it("keeps the plain connecting note when no prompt can appear", () => {
    renderDialog(
      undefined,
      layerOffer({ state: "probing", permission: "granted" }),
    );

    expect(screen.getByText(/Connecting the Audio Layer…/)).toBeDefined();
    expect(screen.queryByText(/accept the prompt/u)).toBeNull();
  });

  it("offers the OS launch when absent and the page can launch", () => {
    const layer = layerOffer({ state: "absent", canLaunch: true });
    renderDialog(undefined, layer);

    expect(
      screen.getByText("No Audio Layer is running on this computer."),
    ).toBeDefined();
    expect(screen.getByText(/choose Open/u)).toBeDefined();

    fireEvent.click(
      screen.getByRole("button", { name: "Open Amphitheater Audio Layer" }),
    );
    // The launch is its own gesture — never a probe in disguise.
    expect(layer.onLaunch).toHaveBeenCalledTimes(1);
    expect(layer.onConnect).not.toHaveBeenCalled();

    // Try again stays a plain probe, beside the launch.
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(layer.onConnect).toHaveBeenCalledTimes(1);
    expect(layer.onLaunch).toHaveBeenCalledTimes(1);
  });

  it("offers no launch where the page can't — a phone has no daemon to start", () => {
    renderDialog(undefined, layerOffer({ state: "absent", canLaunch: false }));

    expect(
      screen.queryByRole("button", { name: "Open Amphitheater Audio Layer" }),
    ).toBeNull();
    expect(screen.queryByText(/choose Open/u)).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
  });

  it("waits while the OS starts the daemon, with a way out", () => {
    const onDisconnect = vi.fn();

    renderDialog(
      undefined,
      layerOffer({ state: "launching", onDisconnect }),
    );

    expect(
      screen.getByText(/Waiting for the Audio Layer to start/u),
    ).toBeDefined();
    // Nothing to click but Stop: the wait is the bridge's.
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Stop connecting" }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
  });
});

describe("ShareDialog", () => {
  it("carries the quality picker and reports changes", () => {
    const onProfileChange = vi.fn();

    render(
      <ShareDialog
        profileId="1080p30"
        onProfileChange={onProfileChange}
        onConfirm={ON_CONFIRM}
        onCancel={ON_CANCEL}
      />,
    );

    fireEvent.change(screen.getByRole("combobox", { name: "Quality" }), {
      target: { value: "720p60" },
    });

    expect(onProfileChange).toHaveBeenCalledWith("720p60");
  });

  it("confirms into a share start, cancel closes without starting", () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(ON_CANCEL).toHaveBeenCalledTimes(1);
    expect(ON_CONFIRM).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Start sharing" }));

    expect(ON_CONFIRM).toHaveBeenCalledTimes(1);
  });

  it("funnels Escape (the native cancel event) through onCancel", () => {
    renderDialog();

    // RTL has no fireEvent.cancel; dispatch the raw native event —
    // React's onCancel hears it the same way it hears Escape.
    fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { cancelable: true }),
    );

    expect(ON_CANCEL).toHaveBeenCalledTimes(1);
    expect(ON_CONFIRM).not.toHaveBeenCalled();
  });

  it("closes on a backdrop click — one that lands on the dialog, not its content", () => {
    renderDialog();

    // The backdrop click's target IS the dialog element.
    fireEvent.click(screen.getByRole("dialog"));

    expect(ON_CANCEL).toHaveBeenCalledTimes(1);
    expect(ON_CONFIRM).not.toHaveBeenCalled();

    // A content click rides the inner panel, not the dialog element.
    fireEvent.click(screen.getByRole("combobox", { name: "Quality" }));

    expect(ON_CANCEL).toHaveBeenCalledTimes(1);
  });

  it("carries the app-audio section on the desktop shell", () => {
    const audio = desktopAudio({ picked: ["pid:1"] });

    renderDialog(audio);

    // The checklist is the whole choice now: no mode radios, apps
    // resolve, and the checked one carries its key.
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByRole("checkbox", { name: "firefox" })).toBeTruthy();

    fireEvent.click(screen.getByRole("checkbox", { name: "firefox" }));

    expect(audio.onToggleApp).toHaveBeenCalledWith("pid:1");
  });

  it("greys out apps a live stream already taps — disabled, unchecked, with the hint (v7)", () => {
    const audio = desktopAudio({
      apps: [
        { pid: 1, name: "firefox", sourceIds: ["1"] },
        { pid: 2, name: "mpv", sourceIds: ["2"] },
      ],
      picked: ["pid:1", "pid:2"],
      inUse: ["pid:1"],
    });

    renderDialog(audio);

    // firefox is taken: checked in the persisted pick, but it reads
    // unchecked here and can't be toggled — the hint says why (and
    // rides in the accessible name, so the row is matched loosely).
    const firefox = screen.getByRole("checkbox", {
      name: /firefox/,
    }) as HTMLInputElement;

    expect(firefox.disabled).toBe(true);
    expect(firefox.checked).toBe(false);
    expect(screen.getByText("In another stream")).toBeTruthy();

    fireEvent.click(firefox);
    expect(audio.onToggleApp).not.toHaveBeenCalledWith("pid:1");

    // mpv is free: checked, enabled, tappable.
    const mpv = screen.getByRole("checkbox", {
      name: "mpv",
    }) as HTMLInputElement;

    expect(mpv.disabled).toBe(false);
    expect(mpv.checked).toBe(true);

    fireEvent.click(mpv);
    expect(audio.onToggleApp).toHaveBeenCalledWith("pid:2");
  });

  it("hides the app-audio section for browsers", () => {
    renderDialog();

    expect(screen.queryByText("App audio")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("never auto-connects when a prompt may appear — the Connect button is the gesture", () => {
    const layer = layerOffer({ state: "idle", permission: "prompt" });
    renderDialog(undefined, layer);

    // The dialog's open must not fire the LNA prompt: an idle layer
    // waits for the click, whatever the permission says.
    expect(layer.onConnect).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Connect to the Desktop Audio Layer",
      }),
    );

    expect(layer.onConnect).toHaveBeenCalledTimes(1);
  });

  it("auto-connects a granted permission from the open — no button, no prompt", () => {
    const layer = layerOffer({ state: "idle", permission: "granted" });
    renderDialog(undefined, layer);

    // Granted can't prompt — the connect is silent, so it rides the
    // dialog's open: returning users skip the button entirely.
    expect(layer.onConnect).toHaveBeenCalledTimes(1);
  });

  it("kicks once per open — Stop connecting stays stopped", () => {
    const layer = layerOffer({ state: "idle", permission: "granted" });
    const { rerender } = render(
      <ShareDialog
        profileId="1080p30"
        onProfileChange={vi.fn()}
        layer={layer}
        onConfirm={ON_CONFIRM}
        onCancel={ON_CANCEL}
      />,
    );

    expect(layer.onConnect).toHaveBeenCalledTimes(1);

    // Stop connecting lands back in idle; the re-render (a fresh
    // layer object, as RoomLive builds per render) must not undo
    // the user's stop.
    rerender(
      <ShareDialog
        profileId="1080p30"
        onProfileChange={vi.fn()}
        layer={{ ...layer, state: "idle" }}
        onConfirm={ON_CONFIRM}
        onCancel={ON_CANCEL}
      />,
    );

    expect(layer.onConnect).toHaveBeenCalledTimes(1);
  });

  it("names the single-client refusal and offers retry", () => {
    const layer = layerOffer({ state: "busy" });
    renderDialog(undefined, layer);

    expect(screen.getByText(/already connected in another tab/u)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(layer.onConnect).toHaveBeenCalledTimes(1);
  });

  it("names the origin-gate refusal and points at the tray", () => {
    const layer = layerOffer({ state: "not-allowed" });
    renderDialog(undefined, layer);

    expect(screen.getByText(/isn't allowed yet/u)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(layer.onConnect).toHaveBeenCalledTimes(1);
  });

  it("retries an absent layer — a daemon started later is one click away", () => {
    const layer = layerOffer({ state: "absent" });
    renderDialog(undefined, layer);

    expect(
      screen.queryByText(/declined/u),
      "a queryable permission turns a decline into the denied state",
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(layer.onConnect).toHaveBeenCalledTimes(1);
  });

  it("hedges the absent copy where a decline can't be told from silence", () => {
    // Firefox 147–149: the prompt exists, the permission doesn't —
    // a declined prompt reads absent, so the copy must say so.
    renderDialog(
      undefined,
      layerOffer({ state: "absent", permission: "unsupported" }),
    );

    expect(screen.getByText(/No Audio Layer is running/u)).toBeDefined();
    expect(screen.getByText(/declined/u)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  });

  it("narrates every dead end instead of a button", () => {
    renderDialog(
      undefined,
      layerOffer({ state: "probing", permission: "granted" }),
    );
    expect(
      screen.getByText(/Connecting the Audio Layer…/),
      "the connecting note leads with the base status",
    ).toBeDefined();
    expect(
      screen.queryByRole("button", {
        name: "Connect to the Desktop Audio Layer",
      }),
    ).toBeNull();

    cleanup();
    renderDialog(undefined, layerOffer({ state: "absent" }));
    expect(
      screen.getByText("No Audio Layer is running on this computer."),
    ).toBeDefined();

    cleanup();
    renderDialog(
      undefined,
      layerOffer({ state: "idle", permission: "denied" }),
    );
    expect(screen.getByText(/site settings/u)).toBeDefined();

    cleanup();
    renderDialog(undefined, layerOffer({ state: "daemon-outdated" }));
    expect(screen.getByText(/too old/u)).toBeDefined();

    cleanup();
    renderDialog(undefined, layerOffer({ state: "client-outdated" }));
    expect(screen.getByText(/reload it/u)).toBeDefined();
  });

  it("retries from a failed connect, and hides the offer once connected", () => {
    const layer = layerOffer({ state: "failed" });
    renderDialog(undefined, layer);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(layer.onConnect).toHaveBeenCalledTimes(1);

    cleanup();
    // Connected: the picker replaces the offer — nothing of the
    // layer section remains (RoomLive swaps in audio apps).
    renderDialog(
      {
        apps: [],
        picked: [],
        onToggleApp: vi.fn(),
        onRefresh: vi.fn(),
      },
      layerOffer({ state: "connected" }),
    );
    expect(screen.getByText("App audio")).toBeDefined();
    expect(
      screen.queryByRole("button", {
        name: "Connect to the Desktop Audio Layer",
      }),
    ).toBeNull();
  });
});

// ── The tabs (WC3): a screen or a webcam, chosen at the moment of
// sharing. The camera is injected exactly as the e2e injects
// getDisplayMedia: headless jsdom has no mediaDevices either.
class FakeTrack extends EventTarget {
  readonly kind = "video";
  readonly readyState = "live";
  stopped = false;

  stop(): void {
    this.stopped = true;
  }
}

function fakeCamera(): { stream: MediaStream; track: FakeTrack } {
  const track = new FakeTrack();

  return {
    track,
    stream: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream,
  };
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

const screenTab = () => screen.getByRole("tab", { name: "Share your screen" });
const cameraTab = () => screen.getByRole("tab", { name: "Share webcam" });
const startButton = () =>
  screen.getByRole("button", { name: "Start sharing" }) as HTMLButtonElement;
const startDisabled = () => startButton().disabled;

/** Lets a pending getUserMedia settle and React flush. */
const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

function renderBare(onConfirm = vi.fn(), onCancel = vi.fn()) {
  return render(
    <ShareDialog
      profileId="1080p30"
      onProfileChange={vi.fn()}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
}

/** Opens the dialog and activates the webcam tab (the click IS the activation). */
function openWebcamTab(onConfirm = vi.fn(), onCancel = vi.fn()) {
  const view = renderBare(onConfirm, onCancel);

  fireEvent.click(cameraTab());

  return { ...view, onConfirm, onCancel };
}

describe("ShareDialog — the tabs (WC3)", () => {
  it("opens on the screen tab and never asks for the camera", () => {
    renderDialog();

    expect(screenTab().getAttribute("aria-selected")).toBe("true");
    expect(cameraTab().getAttribute("aria-selected")).toBe("false");
    expect(screen.getByRole("combobox", { name: "Quality" })).toBeTruthy();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("activating the webcam tab asks once — video only — and swaps the panel", () => {
    getUserMedia.mockImplementation(() => new Promise(() => {}));

    renderDialog();
    fireEvent.click(cameraTab());

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledWith({
      video: CAMERA_PROFILE.capture,
      audio: false,
    });

    expect(cameraTab().getAttribute("aria-selected")).toBe("true");
    expect(screenTab().getAttribute("aria-selected")).toBe("false");

    // No quality picker and no app audio on a webcam (D3).
    expect(screen.queryByRole("combobox", { name: "Quality" })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(
      "Allow camera access if your browser asks — a preview appears here.",
    );

    // Start sharing waits for the preview.
    expect(startDisabled()).toBe(true);
  });

  it("←/→ move focus without a request; the activation is the click (what Enter and Space fire on a button)", () => {
    renderDialog();
    screenTab().focus();

    fireEvent.keyDown(screenTab(), { key: "ArrowRight" });

    // Focus moved; nothing was activated.
    expect(document.activeElement).toBe(cameraTab());
    expect(cameraTab().getAttribute("aria-selected")).toBe("false");
    expect(getUserMedia).not.toHaveBeenCalled();

    fireEvent.keyDown(cameraTab(), { key: "ArrowLeft" });

    expect(document.activeElement).toBe(screenTab());
    expect(getUserMedia).not.toHaveBeenCalled();

    fireEvent.keyDown(screenTab(), { key: "ArrowRight" });
    fireEvent.click(cameraTab());

    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("shows the live preview once the stream is in — mirrored, named for the camera — and Start sharing unlocks", async () => {
    const { stream } = fakeCamera();

    getUserMedia.mockResolvedValue(stream);

    renderDialog();
    fireEvent.click(cameraTab());
    await flush();

    const video = screen.getByLabelText("Preview of your camera");

    expect((video as HTMLVideoElement).srcObject).toBe(stream);
    // D5: the mirror is the <video>'s alone.
    expect(video.className).toContain("-scale-x-100");
    expect(screen.queryByRole("status")).toBeNull();
    expect(startDisabled()).toBe(false);
  });

  it.each([
    ["NotAllowedError", "denied", "Camera access was declined."],
    ["NotFoundError", "no-camera", "No camera was found on this device."],
    ["NotReadableError", "failed", "The camera didn't start"],
  ])(
    "a %s refusal is the TAB's state: its line, Start sharing disabled, a working Try again",
    async (name, _code, line) => {
      getUserMedia.mockRejectedValue(new DOMException(name, name));

      renderDialog();
      fireEvent.click(cameraTab());
      await flush();

      const status = screen.getByRole("status");

      expect(status.textContent).toContain(line);
      expect(startDisabled()).toBe(true);

      getUserMedia.mockResolvedValue(fakeCamera().stream);

      fireEvent.click(
        within(status).getByRole("button", { name: "Try again" }),
      );
      await flush();

      expect(getUserMedia).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText("Preview of your camera")).toBeTruthy();
      expect(startDisabled()).toBe(false);
    },
  );

  it("no camera API here: the unsupported line, and Start sharing stays disabled", async () => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: undefined,
      configurable: true,
    });

    renderDialog();
    fireEvent.click(cameraTab());
    await flush();

    expect(screen.getByRole("status").textContent).toContain(
      "This browser can't reach a camera here.",
    );
    expect(startDisabled()).toBe(true);
  });

  it.each(["Cancel", "Escape", "backdrop", "tab back"])(
    "%s releases the camera — the light goes off",
    async (exit) => {
      const { stream, track } = fakeCamera();

      getUserMedia.mockResolvedValue(stream);

      const { onCancel } = openWebcamTab();

      await flush();
      expect(track.stopped).toBe(false);

      switch (exit) {
        case "Cancel":
          fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
          break;
        case "Escape":
          fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
          break;
        case "backdrop":
          fireEvent.click(screen.getByRole("dialog"));
          break;
        case "tab back":
          fireEvent.click(screenTab());
          break;
      }

      expect(track.stopped).toBe(true);

      if (exit === "tab back") {
        // Back on the screen: the picker is back and Start is enabled.
        expect(screen.getByRole("combobox", { name: "Quality" })).toBeTruthy();
        expect(startDisabled()).toBe(false);
      } else {
        expect(onCancel).toHaveBeenCalledTimes(1);
      }
    },
  );

  it("confirming hands the camera over WITHOUT stopping it — and the close that follows leaves it alone (ROOM6)", async () => {
    const { stream, track } = fakeCamera();

    getUserMedia.mockResolvedValue(stream);

    const { onConfirm, unmount } = openWebcamTab();

    await flush();
    fireEvent.click(startButton());

    expect(onConfirm).toHaveBeenCalledWith({ source: "camera", stream });
    expect(track.stopped).toBe(false);

    // The parent closes the dialog: the unmount cleanup must not end
    // the tracks the pipeline now owns.
    unmount();

    expect(track.stopped).toBe(false);
  });

  it("the screen tab confirms as a screen — the camera was never asked", () => {
    const onConfirm = vi.fn();

    renderBare(onConfirm);
    fireEvent.click(startButton());

    expect(onConfirm).toHaveBeenCalledWith({ source: "screen" });
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("every open starts on the screen tab (D8) — a reopen never re-asks the camera", async () => {
    getUserMedia.mockResolvedValue(fakeCamera().stream);

    const first = openWebcamTab();

    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    first.unmount();

    renderDialog();

    expect(screenTab().getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("combobox", { name: "Quality" })).toBeTruthy();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
});
