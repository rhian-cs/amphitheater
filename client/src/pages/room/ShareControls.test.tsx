// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScreenShareState } from "../../media/useScreenShare";
import { ShareControls } from "./ShareControls";
import "../../i18n"; // initializes i18next for useTranslation

afterEach(cleanup);

const onStart = vi.fn();
const onStop = vi.fn();

function renderControls(share: ScreenShareState): void {
  render(<ShareControls share={share} onStart={onStart} onStop={onStop} />);
}

function fakeStream(): MediaStream {
  return { getTracks: () => [] } as unknown as MediaStream;
}

describe("ShareControls (D4: the single share button)", () => {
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

  it("becomes Stop sharing while sharing", () => {
    renderControls({ phase: "sharing", stream: fakeStream() });

    fireEvent.click(screen.getByRole("button", { name: "Stop sharing" }));

    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it("offers the retry after a failure", () => {
    renderControls({ phase: "failed", code: "capture-failed" });

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onStart).toHaveBeenCalledTimes(1);
  });
});
