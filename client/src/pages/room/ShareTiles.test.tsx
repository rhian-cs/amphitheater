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
  dddd: "eager-otter",
};

function nameOf(peerId: string): { name: string; isVisitor: boolean } {
  return { name: NAMES[peerId] ?? "unknown", isVisitor: peerId !== "cccc" };
}

// The pin toggle is the tile's only aria-pressed button on these
// fake shares (no stats reader), so scoping by sharer name finds it.
function pinButtonFor(name: string): HTMLElement {
  return screen
    .getByText(name)
    .closest("div")!
    .querySelector("button[aria-pressed]") as HTMLElement;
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

    fireEvent.click(pinButtonFor("bold-lynx"));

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

    fireEvent.click(pinButtonFor("bold-lynx"));

    // bold-lynx stops sharing; the stale pin must not linger.
    rerender(<ShareTiles shares={[two[1]]} nameOf={nameOf} />);

    const list = screen.getByRole("list", { name: "Live screen shares" });

    expect(list.style.gridTemplateColumns).toBe("repeat(1, minmax(0, 1fr))");
    expect(screen.queryByRole("button", { name: "Unpin" })).toBeNull();
  });

  it("multiple pins share the stage equally, the unpinned rest wait in the strip", () => {
    const shares: WatchedShare[] = [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", video: {} as MediaStreamTrack },
      { peerId: "dddd", video: {} as MediaStreamTrack },
    ];

    render(<ShareTiles shares={shares} nameOf={nameOf} />);

    fireEvent.click(pinButtonFor("bold-lynx"));
    fireEvent.click(pinButtonFor("swift-heron"));

    const list = screen.getByRole("list", { name: "Live screen shares" });
    const row = list.firstElementChild as HTMLElement;
    const stage = row.children[0] as HTMLElement;
    const strip = row.children[1] as HTMLElement;

    // The stage is an equal-space 2-column grid holding both pinned
    // shares; the unpinned third waits in the strip.
    const stageGrid = stage.firstElementChild as HTMLElement;

    expect(stageGrid.style.gridTemplateColumns).toBe(
      "repeat(2, minmax(0, 1fr))",
    );
    expect(stage.textContent).toContain("bold-lynx");
    expect(stage.textContent).toContain("swift-heron");
    expect(strip.textContent).toContain("eager-otter");

    // Strip tiles carry the compact controls — no volume slider —
    // while the stage keeps the full row.
    expect(strip.querySelector("input[type=range]")).toBeNull();
    expect(stage.querySelector("input[type=range]")).not.toBeNull();
  });

  it("unpinning one of several pins leaves the others staged", () => {
    const shares: WatchedShare[] = [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", video: {} as MediaStreamTrack },
      { peerId: "dddd", video: {} as MediaStreamTrack },
    ];

    render(<ShareTiles shares={shares} nameOf={nameOf} />);

    fireEvent.click(pinButtonFor("bold-lynx"));
    fireEvent.click(pinButtonFor("swift-heron"));
    fireEvent.click(pinButtonFor("bold-lynx")); // unpin

    const list = screen.getByRole("list", { name: "Live screen shares" });
    const row = list.firstElementChild as HTMLElement;
    const stage = row.children[0] as HTMLElement;
    const strip = row.children[1] as HTMLElement;

    expect(stage.textContent).toContain("swift-heron");
    expect(stage.textContent).not.toContain("bold-lynx");
    expect(strip.textContent).toContain("bold-lynx");
    expect(strip.textContent).toContain("eager-otter");
  });

  it("a stopped share drops only its own pin; survivors keep the stage", () => {
    const three: WatchedShare[] = [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", video: {} as MediaStreamTrack },
      { peerId: "dddd", video: {} as MediaStreamTrack },
    ];

    const { rerender } = render(<ShareTiles shares={three} nameOf={nameOf} />);

    fireEvent.click(pinButtonFor("bold-lynx"));
    fireEvent.click(pinButtonFor("swift-heron"));

    // bold-lynx stops sharing; swift-heron's pin must survive.
    rerender(
      <ShareTiles shares={[three[1], three[2]]} nameOf={nameOf} />,
    );

    const list = screen.getByRole("list", { name: "Live screen shares" });
    const row = list.firstElementChild as HTMLElement;
    const stage = row.children[0] as HTMLElement;
    const strip = row.children[1] as HTMLElement;

    expect(stage.textContent).toContain("swift-heron");
    expect(strip.textContent).toContain("eager-otter");
  });

  it("every share pinned leaves no strip when not sharing oneself", () => {
    const shares: WatchedShare[] = [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", video: {} as MediaStreamTrack },
    ];

    render(<ShareTiles shares={shares} nameOf={nameOf} />);

    fireEvent.click(pinButtonFor("bold-lynx"));
    fireEvent.click(pinButtonFor("swift-heron"));

    const list = screen.getByRole("list", { name: "Live screen shares" });
    const row = list.firstElementChild as HTMLElement;

    // Nothing is left to minimize — the stage grid is the whole row.
    expect(row.children).toHaveLength(1);
    expect(row.children[0].textContent).toContain("bold-lynx");
    expect(row.children[0].textContent).toContain("swift-heron");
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
