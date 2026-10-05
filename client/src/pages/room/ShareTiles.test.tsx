// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { WatchedShare } from "../../media/watchClient";
import { ShareTiles } from "./ShareTiles";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const NAMES: Record<string, string> = {
  bbbb: "bold-lynx",
  cccc: "swift-heron",
};

function nameOf(peerId: string): string {
  return NAMES[peerId] ?? "unknown";
}

describe("ShareTiles", () => {
  it("renders one named tile per sharer", () => {
    const shares: WatchedShare[] = [
      { peerId: "bbbb", video: {} as MediaStreamTrack },
      { peerId: "cccc", audio: {} as MediaStreamTrack },
    ];

    const { container } = render(<ShareTiles shares={shares} nameOf={nameOf} />);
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

  it("gives one share the full width", () => {
    const { container } = render(
      <ShareTiles shares={[{ peerId: "bbbb" }]} nameOf={nameOf} />,
    );

    const grid = container.firstElementChild as HTMLElement;

    expect(grid.style.gridTemplateColumns).toBe("repeat(1, minmax(0, 1fr))");
  });
});
