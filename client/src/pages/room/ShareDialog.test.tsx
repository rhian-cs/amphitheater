// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShareDialog } from "./ShareDialog";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";
import { stubJsdomDialog } from "../../testing/jsdomDialog";
import "../../i18n"; // initializes i18next for useTranslation

// jsdom implements neither showModal nor close on <dialog>.
stubJsdomDialog();

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const ON_CONFIRM = vi.fn();
const ON_CANCEL = vi.fn();

function renderDialog(audio?: ShareAudioPickerProps): void {
  render(
    <ShareDialog
      profileId="1080p30"
      onProfileChange={vi.fn()}
      audio={audio}
      onConfirm={ON_CONFIRM}
      onCancel={ON_CANCEL}
    />,
  );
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
});
