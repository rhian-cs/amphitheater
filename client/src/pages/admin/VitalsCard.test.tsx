// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AdminVitals } from "@amphi/shared/admin";
import { VitalsCard } from "./VitalsCard";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const BASE_VITALS: AdminVitals = {
  now: 1_700_000_000_000,
  startedAt: 1_700_000_000_000 - 11_520_000, // 3h 12m
  uptimeMs: 11_520_000,
  process: {
    rssBytes: 150_000_000,
    maxRssBytes: 160_000_000,
    cpuPercent: 12.3,
  },
  worker: null,
  memory: {
    totalBytes: 16 * 1024 ** 3,
    freeBytes: 8 * 1024 ** 3,
  },
};

// other = used − node − worker; the idle-worker fixture has no worker.
const IDLE_OTHER = 8 * 1024 ** 3 - 150_000_000;

describe("VitalsCard memory bar (one stacked bar, system total)", () => {
  it("summarizes the composition in the bar's accessible label", () => {
    render(<VitalsCard vitals={BASE_VITALS} />);

    // 8439934592 B cascades to GiB: 7.9 GiB (16 GiB renders 16.0)
    const bar = screen.getByRole("img", {
      name: "System memory: node 143 MiB, mediasoup —, other 7.9 GiB of 16.0 GiB",
    });

    // three segments, always present, ordered node → mediasoup → other
    const segments = bar.children;
    expect(segments.length).toBe(3);
    expect(segments[0].className).toContain("bg-primary");
    expect(segments[1].className).toContain("bg-primary-soft");
    expect(segments[2].className).toContain("bg-neutral-600");
  });

  it("scales each segment against the system total", () => {
    render(<VitalsCard vitals={BASE_VITALS} />);

    const bar = screen.getByRole("img", { name: /System memory/ });

    const total = 16 * 1024 ** 3;
    const nodePct = ((150_000_000 / total) * 100).toFixed(2);
    const otherPct = ((IDLE_OTHER / total) * 100).toFixed(2);

    expect(bar.children[0].getAttribute("style")).toBe(
      `width: ${nodePct}%;`,
    );
    expect(bar.children[2].getAttribute("style")).toBe(
      `width: ${otherPct}%;`,
    );
  });

  it("renders legend values with peaks, host line, and idle honesty", () => {
    render(<VitalsCard vitals={BASE_VITALS} />);

    expect(screen.getByText("143 MiB")).toBeTruthy(); // node legend value
    expect(screen.getByText("peak 153 MiB")).toBeTruthy();
    expect(screen.getAllByText("of one core").length).toBe(2); // cpu rows
    expect(screen.getAllByText("mediasoup").length).toBe(2); // legend + cpu
    expect(
      screen.getByText(/Host: 8.0 GiB used · 8.0 GiB free of 16.0 GiB/),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "mediasoup is idle — nothing has been shared since the server started.",
      ),
    ).toBeTruthy();
  });

  it("shows the worker segment once media has run", () => {
    const workerRss = 100_663_296; // 96.0 MiB
    const vitals: AdminVitals = {
      ...BASE_VITALS,
      worker: {
        pid: 4242,
        rssBytes: workerRss,
        maxRssBytes: 104_000_000,
        cpuPercent: 38.2,
      },
    };

    render(<VitalsCard vitals={vitals} />);

    expect(screen.getByText("96.0 MiB")).toBeTruthy();

    const bar = screen.getByRole("img", { name: /System memory/ });
    const workerPct = (
      (workerRss / (16 * 1024 ** 3)) *
      100
    ).toFixed(2);

    expect(bar.children[1].getAttribute("style")).toBe(
      `width: ${workerPct}%;`,
    );
    expect(screen.queryByText(/idle/)).toBeNull();
  });

  it("keeps other non-negative when our RSS exceeds host used", () => {
    // pathological (freemem skew): other clamps to 0, not negative width
    render(
      <VitalsCard
        vitals={{
          ...BASE_VITALS,
          memory: {
            totalBytes: 16 * 1024 ** 3,
            freeBytes: 16 * 1024 ** 3 - 100_000_000, // used < node RSS
          },
        }}
      />,
    );

    expect(screen.getByText("0 B")).toBeTruthy(); // legend: other
    const bar = screen.getByRole("img", { name: /System memory/ });

    // jsdom's CSSOM normalizes "0.00%" to "0%" in the style attribute
    expect(bar.children[2].getAttribute("style")).toBe("width: 0%;");
  });

  it("ignores container cgroup fields — one bar, the system's", () => {
    render(
      <VitalsCard
        vitals={{
          ...BASE_VITALS,
          memory: {
            ...BASE_VITALS.memory,
            containerCurrentBytes: 412_000_000,
            containerMaxBytes: 1024 ** 3,
          },
        }}
      />,
    );

    expect(screen.queryByText(/Container/)).toBeNull();
    expect(screen.queryByText(/of 1.0 GiB/)).toBeNull();
  });
});
