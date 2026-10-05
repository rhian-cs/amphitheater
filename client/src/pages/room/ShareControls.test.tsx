// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScreenShareState } from "../../media/useScreenShare";
import { ShareControls } from "./ShareControls";
import type { ShareAudioPickerProps } from "./ShareAudioPicker";
import "../../i18n"; // initializes i18next for useTranslation

afterEach(cleanup);

const onStart = vi.fn();
const onStop = vi.fn();
const onProfileChange = vi.fn();

const onModeChange = vi.fn();
const onToggleApp = vi.fn();
const onRefresh = vi.fn();

function renderControls(
  share: ScreenShareState,
  audio?: ShareAudioPickerProps,
): void {
  render(
    <ShareControls
      share={share}
      profileId="1080p30"
      onProfileChange={onProfileChange}
      onStart={onStart}
      onStop={onStop}
      audio={audio}
    />,
  );
}

function fakeStream(): MediaStream {
  return { getTracks: () => [] } as unknown as MediaStream;
}

describe("ShareControls", () => {
  it("offers the share action while idle", () => {
    renderControls({ phase: "idle" });

    fireEvent.click(screen.getByRole("button", { name: "Share your screen" }));

    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("disables the button while starting", () => {
    renderControls({ phase: "starting" });

    const button = screen.getByRole("button", {
      name: "Starting the share…",
    }) as HTMLButtonElement;

    expect(button.disabled).toBe(true);
  });

  it("shows the quality picker in idle and reports changes", () => {
    renderControls({ phase: "idle" });

    fireEvent.change(screen.getByRole("combobox", { name: "Quality" }), {
      target: { value: "720p60" },
    });

    expect(onProfileChange).toHaveBeenCalledWith("720p60");
  });

  it("keeps the picker on failure — lowering quality before a retry is the move", () => {
    renderControls({ phase: "failed", code: "capture-failed" });

    expect(screen.getByRole("combobox", { name: "Quality" })).toBeTruthy();
  });

  it("hides the picker while starting and sharing", () => {
    renderControls({ phase: "starting" });
    expect(screen.queryByRole("combobox")).toBeNull();

    cleanup();
    renderControls({ phase: "sharing", stream: fakeStream() });
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("shows the preview and stop control while sharing", () => {
    renderControls({ phase: "sharing", stream: fakeStream() });

    expect(screen.getByLabelText("Preview of your screen share")).toBeTruthy();
    expect(screen.getByText("You are sharing")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Stop sharing" }));

    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("announces each failure code with its own copy, retry attached", () => {
    const cases: [string, ScreenShareState][] = [
      [
        "Screen capture didn't start",
        { phase: "failed", code: "capture-failed" },
      ],
      ["Already sharing", { phase: "failed", code: "already-shared" }],
      ["Sharing hit a problem", { phase: "failed", code: "media-failed" }],
    ];

    for (const [expected, share] of cases) {
      cleanup();
      onStart.mockClear();

      renderControls(share);

      expect(screen.getByRole("alert").textContent).toContain(expected);

      fireEvent.click(screen.getByRole("button", { name: "Try again" }));

      expect(onStart).toHaveBeenCalledTimes(1);
    }
  });
});

describe("ShareControls app audio (desktop Linux)", () => {
  const APPS: ShareAudioPickerProps["apps"] = [
    { pid: 100, name: "firefox", sourceIds: ["80"] },
    { pid: 0, name: "Spotify", sourceIds: ["90"] },
  ];

  function audioProps(
    overrides: Partial<ShareAudioPickerProps> = {},
  ): ShareAudioPickerProps {
    return {
      apps: APPS,
      mode: "none",
      picked: [],
      onModeChange,
      onToggleApp,
      onRefresh,
      ...overrides,
    };
  }

  it("hides the audio picker for browsers and when sharing", () => {
    renderControls({ phase: "idle" }); // no audio prop at all
    expect(screen.queryByText("App audio")).toBeNull();

    cleanup();
    renderControls({ phase: "idle" }, audioProps({ apps: null }));
    expect(screen.queryByText("App audio")).toBeNull();

    cleanup();
    renderControls({ phase: "starting" }, audioProps());
    expect(screen.queryByText("App audio")).toBeNull();
  });

  it("offers none/all/pick and lists live apps once pick is chosen", () => {
    renderControls({ phase: "idle" }, audioProps());

    expect(screen.getByLabelText("No audio")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Choose apps"));

    // Controlled component: the mode change reports out; the list
    // renders once the owner feeds the new mode back in.
    expect(onModeChange).toHaveBeenCalledWith("pick");
    cleanup();
    renderControls({ phase: "idle" }, audioProps({ mode: "pick" }));

    expect(screen.getByLabelText("firefox")).toBeTruthy();
    expect(screen.getByLabelText("Spotify")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Spotify"));
    expect(onToggleApp).toHaveBeenCalledWith("name:Spotify");
  });

  it("offers a manual refresh beside the legend", () => {
    renderControls({ phase: "idle" }, audioProps());

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("says so when no apps are playing audio", () => {
    renderControls(
      { phase: "idle" },
      audioProps({ mode: "pick", apps: [] }),
    );

    expect(
      screen.getByText("No apps are playing audio right now."),
    ).toBeTruthy();
  });
});
