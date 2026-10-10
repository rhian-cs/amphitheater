// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AdminNetworkHistory } from "@amphi/shared/admin";
import { NetworkCard } from "./NetworkCard";
import "../../i18n"; // initializes i18next for useTranslation

// recharts needs layout (ResizeObserver, real widths) that jsdom
// doesn't have — and this suite asserts text, not pixels. The real
// chart render is covered by the browser e2e.
vi.mock("recharts", () => ({
  Area: () => null,
  AreaChart: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  CartesianGrid: () => null,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const T0 = 1_700_000_000_000;
const BUCKET_MS = 180_000; // 24h → 3-minute buckets

function history(
  overrides: Partial<AdminNetworkHistory> = {},
): AdminNetworkHistory {
  return {
    window: "24h",
    fromMs: T0 - 24 * 3600 * 1000,
    toMs: T0,
    bucketMs: BUCKET_MS,
    points: [
      { t: T0 - 3 * BUCKET_MS, inBytes: 1_000_000, outBytes: 10_000_000, peers: 3 },
      { t: T0 - 2 * BUCKET_MS, inBytes: 2_000_000, outBytes: 20_000_000, peers: 5 },
    ],
    rooms: [
      {
        id: "aaaabbbbccccdddd",
        startedAt: T0 - 4 * BUCKET_MS,
        endedAt: null,
        inBytes: 3_000_000,
        outBytes: 30_000_000,
        peakPeers: 5,
      },
      {
        id: "eeeeffffeeeeffff",
        startedAt: T0 - 10 * BUCKET_MS,
        endedAt: T0 - 5 * BUCKET_MS,
        inBytes: 0,
        outBytes: 0,
        peakPeers: 1,
      },
    ],
    ...overrides,
  };
}

describe("NetworkCard (phase 2)", () => {
  it("renders totals, peak rate, readout and both room sessions", () => {
    render(
      <NetworkCard
        history={history()}
        window="24h"
        onWindowChange={() => {}}
        loadFailed={false}
      />,
    );

    // Totals + peak over the window: 3 MB in, 30 MB out, fastest
    // bucket 20 MB/180 s ≈ 0.9 Mb/s. (The line interleaves JSX
    // fragments, so match on the paragraph's own text.)
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === "P" &&
          element.textContent ===
            "2.9 MiB in · 28.6 MiB out · peak 0.9 Mb/s out",
      ),
    ).toBeTruthy();

    // Readout shows the LATEST point when nothing is hovered: the
    // latest in-rate is 0.089 Mb/s — under the 0.1 floor.
    expect(
      screen.getByText(
        /· in < 0\.1 Mb\/s · out 0\.9 Mb\/s · 5 watching/,
      ),
    ).toBeTruthy();

    // Live session first, marked; the ended one carries its end time.
    expect(screen.getByText("aaaabbbbccccdddd")).toBeTruthy();
    expect(screen.getByText("live")).toBeTruthy();
    expect(screen.getByText("eeeeffffeeeeffff")).toBeTruthy();

    // Occupied-but-silent rooms are the "it wasn't the app" proof.
    expect(screen.getByText("Rooms in this window")).toBeTruthy();
  });

  it("renders the empty state when the window has no traffic", () => {
    render(
      <NetworkCard
        history={history({
          points: [
            { t: T0 - BUCKET_MS, inBytes: 0, outBytes: 0, peers: 0 },
          ],
        })}
        window="24h"
        onWindowChange={() => {}}
        loadFailed={false}
      />,
    );

    expect(screen.getByText(/No traffic in this window/)).toBeTruthy();
    expect(screen.queryByText("peak")).toBeNull();
  });

  it("switches windows through the picker", () => {
    const onWindowChange = vi.fn();

    render(
      <NetworkCard
        history={history()}
        window="24h"
        onWindowChange={onWindowChange}
        loadFailed={false}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Last 7 days" }),
    );

    expect(onWindowChange).toHaveBeenCalledWith("7d");
  });

  it("flags failed refreshes without dropping the last good history", () => {
    render(
      <NetworkCard
        history={history()}
        window="24h"
        onWindowChange={() => {}}
        loadFailed
      />,
    );

    expect(screen.getByRole("alert").textContent).toMatch(
      /showing the last good data/,
    );
    expect(screen.getByText("aaaabbbbccccdddd")).toBeTruthy();
  });
});
