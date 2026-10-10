import { describe, expect, it } from "vitest";
import {
  formatBitrate,
  formatBytes,
  formatDuration,
  formatPercent,
  formatUptime,
} from "./format";

describe("formatBytes", () => {
  it("renders sub-KiB values as bytes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
  });

  it("renders scaled units, integers once past 100", () => {
    expect(formatBytes(1024)).toBe("1.0 KiB");
    expect(formatBytes(50_331_648)).toBe("48.0 MiB");
    expect(formatBytes(150_000_000)).toBe("143 MiB");
    expect(formatBytes(3 * 1024 ** 3)).toBe("3.0 GiB");
  });

  it("renders absent values as a dash", () => {
    expect(formatBytes(null)).toBe("—");
    expect(formatBytes(undefined)).toBe("—");
    expect(formatBytes(Number.NaN)).toBe("—");
  });
});

describe("formatUptime", () => {
  it("renders hours and minutes past the hour mark", () => {
    expect(formatUptime(3 * 3_600_000 + 12 * 60_000)).toBe("3h 12m");
  });

  it("renders minutes and padded seconds under the hour mark", () => {
    expect(formatUptime(4 * 60_000 + 5_000)).toBe("4m 05s");
    expect(formatUptime(0)).toBe("0m 00s");
  });
});

describe("formatPercent", () => {
  it("renders a ratio with one decimal", () => {
    expect(formatPercent(38.25)).toBe("38.3 %");
  });

  it("renders the windowless first read as a dash", () => {
    expect(formatPercent(null)).toBe("—");
  });
});

describe("formatBitrate", () => {
  it("renders provider units (decimal megabits)", () => {
    // 20 MB over 180 s = 111_111 B/s ≈ 0.889 Mb/s.
    expect(formatBitrate(111_111)).toBe("0.9 Mb/s");
    expect(formatBitrate(12_500_000)).toBe("100 Mb/s"); // 1e8 bits/s
    expect(formatBitrate(1_250_000)).toBe("10.0 Mb/s");
    expect(formatBitrate(0)).toBe("< 0.1 Mb/s");
    expect(formatBitrate(null)).toBe("—");
  });
});

describe("formatDuration", () => {
  it("renders spans as h/m", () => {
    expect(formatDuration(83 * 60_000)).toBe("1h 23m");
    expect(formatDuration(45 * 60_000)).toBe("45m");
    expect(formatDuration(90_000)).toBe("1m");
  });
});
