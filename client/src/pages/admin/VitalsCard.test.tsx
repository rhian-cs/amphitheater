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

describe("VitalsCard (9b)", () => {
  it("renders uptime, memory meters and the idle-worker honesty", () => {
    render(<VitalsCard vitals={BASE_VITALS} />);

    expect(screen.getByText("Up 3h 12m")).toBeTruthy();
    expect(screen.getByText("143 MiB")).toBeTruthy(); // node RSS
    expect(screen.getByText("peak 153 MiB")).toBeTruthy(); // node high-water
    expect(screen.getAllByText("of one core").length).toBe(2); // cpu rows
    expect(screen.getAllByText("mediasoup").length).toBe(2); // memory + cpu rows
    expect(
      screen.getByText(
        "mediasoup is idle — nothing has been shared since the server started.",
      ),
    ).toBeTruthy();
  });

  it("shows worker rows instead of the idle note once media has run", () => {
    const vitals: AdminVitals = {
      ...BASE_VITALS,
      worker: {
        pid: 4242,
        rssBytes: 100_663_296, // 96.0 MiB
        maxRssBytes: 104_000_000,
        cpuPercent: 38.2,
      },
    };

    render(<VitalsCard vitals={vitals} />);

    expect(screen.getByText("96.0 MiB")).toBeTruthy();
    expect(screen.getAllByText("38.2 %").length).toBe(1);
    expect(screen.queryByText(/idle/)).toBeNull();
  });

  it("renders the container row only when a cgroup reports in", () => {
    const { unmount } = render(<VitalsCard vitals={BASE_VITALS} />);

    expect(screen.queryByText("Container")).toBeNull();

    unmount();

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

    expect(screen.getByText("Container")).toBeTruthy();
    expect(screen.getByText("393 MiB")).toBeTruthy(); // 412e6 bytes
    expect(screen.getByText("of 1.0 GiB")).toBeTruthy(); // cgroup budget
  });

  it("renders the no-limit label for unlimited containers", () => {
    render(
      <VitalsCard
        vitals={{
          ...BASE_VITALS,
          memory: {
            ...BASE_VITALS.memory,
            containerCurrentBytes: 412_000_000,
            containerMaxBytes: null,
          },
        }}
      />,
    );

    expect(screen.getByText("Container — no limit")).toBeTruthy();
  });
});
