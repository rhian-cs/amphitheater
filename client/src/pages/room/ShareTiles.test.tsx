// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WatchedShare } from "../../media/watchClient";
import { ShareTiles } from "./ShareTiles";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

// jsdom has no playback and no fullscreen — stub the element surface
// the tiles touch (the audio hook calls play() on mount).
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
});

const NAMES: Record<string, string> = {
  bbbb: "bold-lynx",
  cccc: "swift-heron",
};

function nameOf(peerId: string): { name: string; isVisitor: boolean } {
  return { name: NAMES[peerId] ?? "unknown", isVisitor: peerId !== "cccc" };
}

describe("ShareTiles", () => {
  it("renders one named tile per sharer", () => {
    const shares: WatchedShare[] = [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", audio: {} as MediaStreamTrack },
    ];

    const { container } = render(
      <ShareTiles shares={shares} nameOf={nameOf} />,
    );
    const list = screen.getByRole("list", { name: "Live screen shares" });

    expect(list.tagName).toBe("DIV");
    // <video> gets no ARIA role in jsdom — count the elements.
    expect(container.querySelectorAll("video")).toHaveLength(2);
    expect(screen.getByText("bold-lynx").tagName).toBe("SPAN");
    expect(screen.getByText("swift-heron").tagName).toBe("SPAN");
  });

  it("lays two shares out as two columns", () => {
    const shares: WatchedShare[] = [{ peerId: "bbbb" }, { peerId: "cccc" }];

    const { container } = render(
      <ShareTiles shares={shares} nameOf={nameOf} />,
    );
    const grid = container.firstElementChild as HTMLElement;

    expect(grid.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
  });

  it("pinned share takes the stage, the rest collapse to a strip", () => {
    const shares: WatchedShare[] = [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", video: {} as MediaStreamTrack },
    ];

    render(<ShareTiles shares={shares} nameOf={nameOf} />);

    // Two tiles means two Pin buttons — scope to bold-lynx's tile
    // (the pin is the only aria-pressed button in a caption bar).
    const lynxPin = screen
      .getByText("bold-lynx")
      .closest("div")!
      .querySelector("button[aria-pressed]") as HTMLElement;

    fireEvent.click(lynxPin);

    const list = screen.getByRole("list", { name: "Live screen shares" });
    // list → wrapper row (stage + strip) so the strip can flip
    // side/bottom on the container query.
    const row = list.firstElementChild as HTMLElement;
    const stage = row.children[0] as HTMLElement;
    const strip = row.children[1] as HTMLElement;

    // Grid styling is gone; the stage holds the pinned sharer and the
    // strip holds the other in a shrunken slot.
    expect(list.style.gridTemplateColumns).toBe("");
    expect(stage.textContent).toContain("bold-lynx");
    expect(strip.textContent).toContain("swift-heron");
    expect(strip.firstElementChild?.className).toContain("w-64");
    expect(screen.getByRole("button", { name: "Unpin" })).toBeTruthy();

    // Unpinning restores the grid.
    fireEvent.click(screen.getByRole("button", { name: "Unpin" }));
    expect(list.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
  });

  it("falls back to the grid when the pinned share goes away", () => {
    const two: WatchedShare[] = [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", video: {} as MediaStreamTrack },
    ];

    const { rerender } = render(<ShareTiles shares={two} nameOf={nameOf} />);

    const lynxPin = screen
      .getByText("bold-lynx")
      .closest("div")!
      .querySelector("button[aria-pressed]") as HTMLElement;

    fireEvent.click(lynxPin);

    // bold-lynx stops sharing; the stale pin must not linger.
    rerender(<ShareTiles shares={[two[1]]} nameOf={nameOf} />);

    const list = screen.getByRole("list", { name: "Live screen shares" });

    expect(list.style.gridTemplateColumns).toBe("repeat(1, minmax(0, 1fr))");
    expect(screen.queryByRole("button", { name: "Unpin" })).toBeNull();
  });

  it("gives one share the full width", () => {
    const { container } = render(
      <ShareTiles shares={[{ peerId: "bbbb" }]} nameOf={nameOf} />,
    );

    const grid = container.firstElementChild as HTMLElement;

    expect(grid.style.gridTemplateColumns).toBe("repeat(1, minmax(0, 1fr))");
  });

  it("rides the sharer's own stream as a veiled tile in the same grid", () => {
    const stream = { getTracks: () => [] } as unknown as MediaStream;

    const { container } = render(
      <ShareTiles
        shares={[{ peerId: "bbbb" }]}
        nameOf={nameOf}
        selfStream={stream}
      />,
    );

    const grid = container.firstElementChild as HTMLElement;

    // The self tile counts toward the geometry: 2 shares → 2 columns.
    expect(grid.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
    expect(container.querySelectorAll("video")).toHaveLength(2);
    expect(screen.getByText("Your Stream")).toBeTruthy();

    // It is a mirror, not a watch target — no controls, no pin —
    // and the label scales with the card, one line always.
    const veil = screen.getByText("Your Stream").closest("div");
    expect(veil?.querySelector("button")).toBeNull();
    expect(screen.getByText("Your Stream").className).toContain("6cqw");
    expect(screen.getByText("Your Stream").className).toContain("whitespace-nowrap");
  });
});
