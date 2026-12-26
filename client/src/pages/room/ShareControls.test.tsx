// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ShareSessionView } from "../../media/useScreenShares";
import { ShareControls } from "./ShareControls";
import "../../i18n"; // initializes i18next for useTranslation

afterEach(cleanup);

const onStart = vi.fn();
const onCancel = vi.fn();

const IDLE: ShareSessionView = {
  attempting: false,
  failure: null,
  shares: [],
};

function fakeStream(): MediaStream {
  return { getTracks: () => [] } as unknown as MediaStream;
}

/** A session view with `count` live streams (and nothing else). */
function live(count: number): ShareSessionView {
  return {
    ...IDLE,
    shares: Array.from({ length: count }, (_, index) => ({
      shareId: `self-${index + 1}`,
      stream: fakeStream(),
      source: "screen" as const,
    })),
  };
}

function renderControls(sharing: ShareSessionView = IDLE): void {
  render(
    <ShareControls sharing={sharing} onStart={onStart} onCancel={onCancel} />,
  );
}

describe("ShareControls (D4: the single share button)", () => {
  it("offers the share action while idle", () => {
    renderControls();

    fireEvent.click(screen.getByRole("button", { name: "Start sharing" }));

    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("offers Cancel (clickable) while starting — the escape hatch", () => {
    renderControls({ ...IDLE, attempting: true });

    // Stranded portal captures taught us: starting must be
    // cancellable, never a dead disabled button.
    const button = screen.getByRole("button", {
      name: "Cancel",
    }) as HTMLButtonElement;

    expect(button.disabled).toBe(false);

    fireEvent.click(button);

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  it("reads Start sharing with a stream live too — one button, no Stop here (D2)", () => {
    renderControls(live(1));

    const button = screen.getByRole("button", { name: "Start sharing" });

    // The next start is its own pre-share dialog: the pickers open
    // afresh, so a second stream picks its own quality and app audio
    // — or a webcam. The button never says "more" (ruled 2026-12-26).
    fireEvent.click(button);

    expect(onStart).toHaveBeenCalledTimes(1);
    // Stopping is per tile (SelfTile) — the header never ends a stream.
    expect(screen.queryByRole("button", { name: "Stop sharing" })).toBeNull();
    expect(
      screen.getAllByRole("button", { name: "Start sharing" }),
    ).toHaveLength(1);
  });

  it("offers the retry after a failure", () => {
    renderControls({ ...IDLE, failure: "capture-failed" });

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("offers the retry beside a live stream — the failure outranks the start", () => {
    renderControls({ ...live(1), failure: "share-limit-reached" });

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Start sharing" })).toBeNull();
  });

  it("disables with the limit copy at the cap, number-free", () => {
    renderControls(live(5));

    const button = screen.getByRole("button", {
      name: "Stream limit reached",
    }) as HTMLButtonElement;

    expect(button.disabled).toBe(true);
    expect(button.textContent).not.toMatch(/\d/);

    fireEvent.click(button);

    expect(onStart).not.toHaveBeenCalled();
  });

  it("the cap outranks a failure on record — the server's count is the truth", () => {
    // A sixth refused server-side while five read live here (a share
    // still tearing down, say): the honest button is still disabled.
    renderControls({ ...live(5), failure: "share-limit-reached" });

    expect(
      screen.getByRole("button", { name: "Stream limit reached" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("Cancel outranks everything while a start is in flight", () => {
    renderControls({
      ...live(5),
      attempting: true,
      failure: "media-failed",
    });

    const cancel = screen.getByRole("button", { name: "Cancel" });

    expect((cancel as HTMLButtonElement).disabled).toBe(false);
    expect(
      screen.queryByRole("button", { name: "Stream limit reached" }),
    ).toBeNull();
  });
});
