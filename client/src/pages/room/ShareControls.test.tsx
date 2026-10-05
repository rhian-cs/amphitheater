// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScreenShareState } from "../../media/useScreenShare";
import { ShareControls } from "./ShareControls";
import "../../i18n"; // initializes i18next for useTranslation

afterEach(cleanup);

function renderControls(share: ScreenShareState): void {
  render(<ShareControls share={share} onStart={onStart} onStop={onStop} />);
}

const onStart = vi.fn();
const onStop = vi.fn();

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
