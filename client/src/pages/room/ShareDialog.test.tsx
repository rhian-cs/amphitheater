// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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
