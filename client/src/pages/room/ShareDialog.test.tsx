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
    ...overrides,
  };
}

function desktopAudio(overrides: Partial<ShareAudioPickerProps> = {}) {
  return {
    apps: [{ pid: 1, name: "firefox", sourceIds: ["1"] }],
    mode: "pick",
    picked: [],
    onModeChange: vi.fn(),
    onToggleApp: vi.fn(),
    onRefresh: vi.fn(),
    ...overrides,
  } satisfies ShareAudioPickerProps;
}

describe("ShareDialog layer section", () => {
  it("offers a way out of the pairing window while connecting", () => {
    const onDisconnect = vi.fn();

    renderDialog(undefined, layerOffer({ state: "connecting", onDisconnect }));

    fireEvent.click(screen.getByRole("button", { name: "Stop connecting" }));
    expect(onDisconnect).toHaveBeenCalledTimes(1);
    // The dialog's own cancel is a different button — untouched here.
    expect(ON_CANCEL).not.toHaveBeenCalled();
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

    // The section is live: mode radios resolve, checked apps resolve.
    fireEvent.click(screen.getByRole("radio", { name: "All apps" }));

    expect(audio.onModeChange).toHaveBeenCalledWith("all");

    fireEvent.click(screen.getByRole("checkbox", { name: "firefox" }));

    expect(audio.onToggleApp).toHaveBeenCalledWith("pid:1");
  });

  it("hides the app-audio section for browsers", () => {
    renderDialog();

    expect(screen.queryByText("App audio")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
  });

  it("opens an idle layer on the share click itself (the LNA gesture)", () => {
    const layer = layerOffer({ state: "idle", permission: "prompt" });
    renderDialog(undefined, layer);

    // The dialog's open IS the gesture — an idle layer starts
    // connecting without waiting for a second button press.
    expect(layer.onConnect).toHaveBeenCalledTimes(1);
  });

  it("still offers the connect button after a cancelled attempt", () => {
    const layer = layerOffer({ state: "idle", permission: "prompt" });
    renderDialog(undefined, layer);
    expect(layer.onConnect).toHaveBeenCalledTimes(1); // the open kick

    fireEvent.click(
      screen.getByRole("button", { name: "Connect the Audio Layer" }),
    );

    expect(layer.onConnect).toHaveBeenCalledTimes(2);
  });

  it("names the single-client refusal and offers retry", () => {
    const layer = layerOffer({ state: "busy" });
    renderDialog(undefined, layer);

    expect(
      screen.getByText(/already connected in another tab/u),
    ).toBeDefined();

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

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(layer.onConnect).toHaveBeenCalledTimes(1);
  });

  it("narrates every dead end instead of a button", () => {
    renderDialog(
      undefined,
      layerOffer({ state: "probing", permission: "granted" }),
    );
    expect(
      screen.getByText(/Connecting the Audio Layer…/),
      "the connecting note leads with the base status"
    ).toBeDefined();
    expect(
      screen.queryByRole("button", { name: "Connect the Audio Layer" }),
    ).toBeNull();

    cleanup();
    renderDialog(undefined, layerOffer({ state: "absent" }));
    expect(
      screen.getByText(
        "No Audio Layer detected on this computer — install it to share app audio.",
      ),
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
        mode: "none",
        picked: [],
        onModeChange: vi.fn(),
        onToggleApp: vi.fn(),
        onRefresh: vi.fn(),
      },
      layerOffer({ state: "connected" }),
    );
    expect(screen.getByText("App audio")).toBeDefined();
    expect(
      screen.queryByRole("button", { name: "Connect the Audio Layer" }),
    ).toBeNull();
  });
});
