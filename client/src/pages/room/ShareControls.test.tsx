// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ScreenShareState } from "../../media/useScreenShares";
import { ShareControls } from "./ShareControls";
import "../../i18n"; // initializes i18next for useTranslation

afterEach(cleanup);

const onStart = vi.fn();
const onStop = vi.fn();
const onCancel = vi.fn();

function renderControls(share: ScreenShareState): void {
  render(
    <ShareControls
      share={share}
      onStart={onStart}
      onStop={onStop}
      onCancel={onCancel}
    />,
  );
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

  it("offers Cancel (clickable) while starting — the escape hatch", () => {
    renderControls({ phase: "starting" });

    // Stranded portal captures taught us: starting must be
    // cancellable, never a dead disabled button.
    const button = screen.getByRole("button", {
      name: "Cancel",
    }) as HTMLButtonElement;

    expect(button.disabled).toBe(false);

    fireEvent.click(button);

    expect(onCancel).toHaveBeenCalledTimes(1);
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
