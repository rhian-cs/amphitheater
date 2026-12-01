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

// Two tiles can carry one name (a sharer's several streams, v7) —
// the nth tile of that name, in render order.
function pinButtonForNth(name: string, index: number): HTMLElement {
  return screen
    .getAllByText(name)
    [index]!.closest("div")!
    .querySelector("button[aria-pressed]") as HTMLElement;
}

describe("ShareTiles", () => {
  it("renders one named tile per sharer", () => {
    const shares: WatchedShare[] = [
      { peerId: "bbbb", shareId: "s-bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", shareId: "s-cccc", audio: {} as MediaStreamTrack },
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
    const shares: WatchedShare[] = [{ peerId: "bbbb", shareId: "s-bbbb" }, { peerId: "cccc", shareId: "s-cccc" }];

    const { container } = render(
      <ShareTiles shares={shares} nameOf={nameOf} />,
    );
    const grid = container.firstElementChild as HTMLElement;

    expect(grid.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
  });

  it("pinned share takes the stage, the rest collapse to a strip", () => {
    const shares: WatchedShare[] = [
      { peerId: "bbbb", shareId: "s-bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", shareId: "s-cccc", video: {} as MediaStreamTrack },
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
      { peerId: "bbbb", shareId: "s-bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", shareId: "s-cccc", video: {} as MediaStreamTrack },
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
      { peerId: "bbbb", shareId: "s-bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", shareId: "s-cccc", video: {} as MediaStreamTrack },
      { peerId: "dddd", shareId: "s-dddd", video: {} as MediaStreamTrack },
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
      { peerId: "bbbb", shareId: "s-bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", shareId: "s-cccc", video: {} as MediaStreamTrack },
      { peerId: "dddd", shareId: "s-dddd", video: {} as MediaStreamTrack },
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
      { peerId: "bbbb", shareId: "s-bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", shareId: "s-cccc", video: {} as MediaStreamTrack },
      { peerId: "dddd", shareId: "s-dddd", video: {} as MediaStreamTrack },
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
      { peerId: "bbbb", shareId: "s-bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", shareId: "s-cccc", video: {} as MediaStreamTrack },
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
      <ShareTiles shares={[{ peerId: "bbbb", shareId: "s-bbbb" }]} nameOf={nameOf} />,
    );

    const grid = container.firstElementChild as HTMLElement;

    expect(grid.style.gridTemplateColumns).toBe("repeat(1, minmax(0, 1fr))");
  });

  it("rides the sharer's own stream as a veiled tile in the same grid", () => {
    const stream = { getTracks: () => [] } as unknown as MediaStream;

    const { container } = render(
      <ShareTiles
        shares={[{ peerId: "bbbb", shareId: "s-bbbb" }]}
        nameOf={nameOf}
        selfStreams={[{ shareId: "self-1", stream }]}
      />,
    );

    const grid = container.firstElementChild as HTMLElement;

    // The self tile counts toward the geometry: 2 shares → 2 columns.
    expect(grid.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
    expect(container.querySelectorAll("video")).toHaveLength(2);
    expect(screen.getByText("Your Stream")).toBeTruthy();

    // It is a mirror, not a watch target — no pin, and no Stop
    // unless the layout is given the handler (a read-only layout
    // stays bare). The label scales with the card, one line always.
    const veil = screen.getByText("Your Stream").closest("div");

    expect(veil?.querySelector("button")).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop sharing" })).toBeNull();
    expect(screen.getByText("Your Stream").className).toContain("6cqw");
    expect(screen.getByText("Your Stream").className).toContain("whitespace-nowrap");
  });

  it("gives the own tile an always-visible Stop that reports its id (v7)", () => {
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    const onStopShare = vi.fn();

    const { container } = render(
      <ShareTiles
        shares={[]}
        nameOf={nameOf}
        selfStreams={[{ shareId: "self-1", stream }]}
        onStopShare={onStopShare}
      />,
    );

    // One own stream: no ordinal anywhere — the plain names.
    const stop = screen.getByRole("button", { name: "Stop sharing" });

    // Outside the veil (a sibling of it, not a child), so it stays put
    // while the veil lifts on hover — and never hover-only (rule 10:
    // no opacity-0, no pointer-events-none in its classes).
    const veil = screen.getByText("Your Stream").closest("div");
    const tile = container.firstElementChild?.firstElementChild;

    expect(veil).not.toContain(stop);
    expect(stop.parentElement?.parentElement).toBe(tile);
    expect(stop.parentElement?.className).toMatch(/top-2 right-2/);
    expect(stop.className).not.toMatch(/opacity-0|pointer-events-none/);
    expect(screen.getByText("Your Stream")).toBeTruthy();

    fireEvent.click(stop);

    expect(onStopShare).toHaveBeenCalledWith("self-1");
  });

  it("rides two of the sharer's own streams as two veiled tiles, keyed apart, stopping apart (v7)", () => {
    const streamOf = (id: string): MediaStream =>
      ({ getTracks: () => [], id }) as unknown as MediaStream;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const onStopShare = vi.fn();

    const { container } = render(
      <ShareTiles
        shares={[]}
        nameOf={nameOf}
        selfStreams={[
          { shareId: "self-1", stream: streamOf("a") },
          { shareId: "self-2", stream: streamOf("b") },
        ]}
        onStopShare={onStopShare}
      />,
    );

    // Two own tiles count toward the geometry — a 2-column grid —
    // each a mirror with its own ordinal label and its own Stop,
    // and no key collision.
    const grid = container.firstElementChild as HTMLElement;

    expect(grid.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
    expect(container.querySelectorAll("video")).toHaveLength(2);
    expect(screen.getByText("Your Stream · 1")).toBeTruthy();
    expect(screen.getByText("Your Stream · 2")).toBeTruthy();
    expect(screen.queryByText("Your Stream")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", { name: "Stop sharing stream 2" }),
    );

    expect(onStopShare).toHaveBeenCalledTimes(1);
    expect(onStopShare).toHaveBeenCalledWith("self-2");
    expect(error.mock.calls.flat().join(" ")).not.toMatch(/same key/);

    error.mockRestore();
  });

  describe("several streams from one sharer (v7)", () => {
    // bold-lynx runs two streams; s-bbbb is their fixture id, so the
    // pair gets explicit ids here.
    const TWO_OF_LYNX: WatchedShare[] = [
      { peerId: "bbbb", shareId: "s1", video: {} as MediaStreamTrack },
      { peerId: "bbbb", shareId: "s2", video: {} as MediaStreamTrack },
    ];

    it("renders both as tiles under the same name, keyed apart", () => {
      // A key that ignored shareId would make React reuse one DOM
      // node for two tiles and say so here.
      const error = vi.spyOn(console, "error").mockImplementation(() => {});

      const { container } = render(
        <ShareTiles shares={TWO_OF_LYNX} nameOf={nameOf} />,
      );

      expect(container.querySelectorAll("video")).toHaveLength(2);
      expect(screen.getAllByText("bold-lynx")).toHaveLength(2);
      expect(
        (container.firstElementChild as HTMLElement).style.gridTemplateColumns,
      ).toBe("repeat(2, minmax(0, 1fr))");
      expect(error.mock.calls.flat().join(" ")).not.toMatch(/same key/);

      error.mockRestore();
    });

    it("pins one of them; the other waits in the strip under the same name", () => {
      render(<ShareTiles shares={TWO_OF_LYNX} nameOf={nameOf} />);

      fireEvent.click(pinButtonForNth("bold-lynx", 1)); // the second stream

      const list = screen.getByRole("list", { name: "Live screen shares" });
      const row = list.firstElementChild as HTMLElement;
      const stage = row.children[0] as HTMLElement;
      const strip = row.children[1] as HTMLElement;

      // The stage holds exactly the pinned stream, alone and full
      // width; the first stream is the strip's one tile. Both still
      // say bold-lynx — the name is the sharer's, the pin is the
      // stream's.
      const stageGrid = stage.firstElementChild as HTMLElement;
      expect(stageGrid.style.gridTemplateColumns).toBe(
        "repeat(1, minmax(0, 1fr))",
      );
      expect(stage.querySelectorAll("video")).toHaveLength(1);
      expect(stage.textContent).toContain("bold-lynx");
      expect(strip.querySelectorAll("video")).toHaveLength(1);
      expect(strip.textContent).toContain("bold-lynx");
      expect(screen.getAllByRole("button", { name: "Unpin" })).toHaveLength(1);

      // Each tile's pin is its own: the stage's reads pressed, the
      // strip's does not.
      expect(
        stage.querySelector("button[aria-pressed]")?.getAttribute("aria-pressed"),
      ).toBe("true");
      expect(
        strip.querySelector("button[aria-pressed]")?.getAttribute("aria-pressed"),
      ).toBe("false");
    });

    it("a stopped stream drops only its own pin; the sharer's other tile survives", () => {
      const withOther: WatchedShare[] = [
        ...TWO_OF_LYNX,
        { peerId: "cccc", shareId: "s3", video: {} as MediaStreamTrack },
      ];

      const { rerender } = render(
        <ShareTiles shares={withOther} nameOf={nameOf} />,
      );

      fireEvent.click(pinButtonForNth("bold-lynx", 0)); // pin stream s1
      expect(screen.getByRole("button", { name: "Unpin" })).toBeTruthy();

      // s1 stops: its pin must go with it, and s2 must not inherit
      // the stage just because it shares the sharer.
      rerender(
        <ShareTiles shares={[withOther[1]!, withOther[2]!]} nameOf={nameOf} />,
      );

      const list = screen.getByRole("list", { name: "Live screen shares" });
      expect(list.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
      expect(screen.queryByRole("button", { name: "Unpin" })).toBeNull();
      expect(screen.getByText("bold-lynx")).toBeTruthy();
      expect(screen.getByText("swift-heron")).toBeTruthy();
    });
  });
});
