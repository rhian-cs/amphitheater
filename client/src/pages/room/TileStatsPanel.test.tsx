// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { KindStatsView, ShareStatsView } from "../../media/streamStats";
import { TileStatsPanel } from "./TileStatsPanel";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const VIDEO: KindStatsView = {
  codec: "VP8",
  width: 1920,
  height: 1080,
  fps: 29.82,
  bitrateKbps: 6123.4,
  jitterMs: 3.06,
  lossPct: 0.12,
};

const AUDIO: KindStatsView = {
  codec: "opus",
  width: null,
  height: null,
  fps: null,
  bitrateKbps: 128.4,
  jitterMs: 4.2,
  lossPct: 0,
};

const BOTH: ShareStatsView = { video: VIDEO, audio: AUDIO };

describe("TileStatsPanel", () => {
  it("renders one section per kind, formatted for humans", () => {
    render(<TileStatsPanel view={BOTH} />);

    expect(screen.getByText("Video")).toBeTruthy();
    expect(screen.getByText("Audio")).toBeTruthy();

    // Video rows: geometry, fps, rate, delay, loss, codec.
    expect(screen.getByText("1920 × 1080")).toBeTruthy();
    expect(screen.getByText("6.1 Mb/s")).toBeTruthy();
    expect(screen.getByText("3.1 ms")).toBeTruthy();
    expect(screen.getByText("0.1 %")).toBeTruthy();
    expect(screen.getByText("VP8")).toBeTruthy();

    // Audio rows: no geometry or fps of its own — those rows belong
    // to the video section alone.
    expect(screen.getByText("128 kb/s")).toBeTruthy();
    expect(screen.getAllByText("Bitrate")).toHaveLength(2);
    expect(screen.getAllByText("Resolution")).toHaveLength(1);
    expect(screen.getAllByText("FPS")).toHaveLength(1);
  });

  it("shows current fps alone when the share declared no target", () => {
    render(<TileStatsPanel view={BOTH} />);

    expect(screen.getByText("29.8")).toBeTruthy();
  });

  it("dims the declared target beside the current fps", () => {
    render(<TileStatsPanel view={BOTH} targetFps={30} />);

    const target = screen.getByText("/ 30");
    expect(target.tagName).toBe("SPAN");
    // The whole cell reads "current / target" (RTL's default matcher
    // sees only direct text nodes, so the cell is checked via the span).
    expect(target.closest("dd")?.textContent).toBe("29.8 / 30");
  });

  it("keeps the grid honest with '—' where the report was silent", () => {
    const sparse: ShareStatsView = {
      video: {
        codec: null,
        width: null,
        height: null,
        fps: null,
        bitrateKbps: null,
        jitterMs: null,
        lossPct: null,
      },
    };

    render(<TileStatsPanel view={sparse} targetFps={60} />);

    // Every value degrades to —; the fps cell keeps its target
    // (— / 60), joined via the span like above.
    expect(screen.getAllByText("—")).toHaveLength(6);
    expect(screen.getByText("/ 60").closest("dd")?.textContent).toBe("— / 60");
  });
});
