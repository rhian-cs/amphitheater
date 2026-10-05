// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WatchedShare } from "../../media/watchClient";
import { ShareTile } from "./ShareTile";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

/** jsdom has no MediaStream or fullscreen — stub the element surface. */
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
});

function fakeTrack(): MediaStreamTrack {
  return { kind: "video" } as MediaStreamTrack;
}

/** <video> gets no ARIA role in jsdom — reach for the element itself. */
function videoOf(container: HTMLElement): HTMLVideoElement {
  const video = container.querySelector("video");

  if (!video) throw new Error("no video element rendered");

  return video;
}

describe("ShareTile", () => {
  it("labels the tile and its video with the sharer's name", () => {
    const share: WatchedShare = { peerId: "bbbb", video: fakeTrack() };

    const { container } = render(<ShareTile share={share} name="bold-lynx" />);

    // getBy* throws when absent, so presence is asserted by resolving.
    expect(screen.getByText("bold-lynx").tagName).toBe("SPAN");
    expect(videoOf(container).getAttribute("aria-label")).toBe(
      "bold-lynx is sharing a screen",
    );
  });

  it("starts muted and unmutes on the button — per-tile audio is opt-in", () => {
    const share: WatchedShare = { peerId: "bbbb", video: fakeTrack() };

    const { container } = render(<ShareTile share={share} name="bold-lynx" />);

    expect(videoOf(container).muted).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Unmute" }));

    expect(videoOf(container).muted).toBe(false);
    expect(screen.getByRole("button", { name: "Mute" }).tagName).toBe("BUTTON");
  });

  it("drives the video element's volume from the slider", () => {
    const share: WatchedShare = { peerId: "bbbb", video: fakeTrack() };

    const { container } = render(<ShareTile share={share} name="bold-lynx" />);

    fireEvent.change(screen.getByRole("slider"), { target: { value: "0.5" } });

    expect(videoOf(container).volume).toBe(0.5);
  });

  it("fullscreens the tile container", () => {
    const share: WatchedShare = { peerId: "bbbb", video: fakeTrack() };

    const { container } = render(<ShareTile share={share} name="bold-lynx" />);
    const box = container.firstElementChild as HTMLElement;

    fireEvent.click(screen.getByRole("button", { name: "Fullscreen" }));

    expect(box.requestFullscreen).toHaveBeenCalled();
  });
});
