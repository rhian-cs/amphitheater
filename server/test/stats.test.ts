import { describe, expect, it } from "vitest";
import type { Worker } from "mediasoup/types";
import {
  hostMemory,
  parseCgroupBytes,
  parseStatm,
  processVitals,
  workerVitals,
} from "../src/stats.js";

describe("parseStatm", () => {
  it("converts the resident-pages field to bytes", () => {
    expect(parseStatm("5231 987 456 12 0 345 0")).toBe(987 * 4096);
  });

  it("accepts a zero resident count", () => {
    expect(parseStatm("0 0")).toBe(0);
  });

  it("rejects non-numeric input", () => {
    expect(parseStatm("garbage")).toBeUndefined();
    expect(parseStatm("")).toBeUndefined();
    expect(parseStatm("-1 -2")).toBeUndefined();
  });
});

describe("parseCgroupBytes", () => {
  it("maps the literal 'max' to null (no cgroup limit)", () => {
    expect(parseCgroupBytes("max")).toBeNull();
    expect(parseCgroupBytes("max\n")).toBeNull();
  });

  it("parses byte counts", () => {
    expect(parseCgroupBytes("123456\n")).toBe(123456);
    expect(parseCgroupBytes("0")).toBe(0);
  });

  it("rejects non-numeric input", () => {
    expect(parseCgroupBytes("12x")).toBeUndefined();
    expect(parseCgroupBytes("")).toBeUndefined();
  });
});

describe("processVitals", () => {
  it("reports bytes and a null CPU on the first (windowless) read", () => {
    const first = processVitals();

    expect(first.rssBytes).toBeGreaterThan(0);
    expect(first.maxRssBytes).toBeGreaterThan(0);
    expect(first.cpuPercent).toBeNull();
  });

  it("reports a CPU ratio once a window exists", async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));

    const second = processVitals();

    expect(second.cpuPercent).toBeGreaterThanOrEqual(0);
  });
});

describe("workerVitals", () => {
  /** A pid beyond any kernel's pid_max: /proc/<pid>/statm cannot exist,
   *  so the current-RSS read deterministically degrades to null. */
  const IMPOSSIBLE_PID = 2_000_000_000;

  function fakeWorker(): Worker {
    return {
      pid: IMPOSSIBLE_PID,
      getResourceUsage: async () => ({
        ru_utime: 1500,
        ru_stime: 500,
        ru_maxrss: 96_000,
        ru_majflt: 0,
        ru_minflt: 100,
      }),
    } as unknown as Worker;
  }

  it("reports peak bytes and null current RSS without /proc", async () => {
    const first = await workerVitals(fakeWorker());

    expect(first.pid).toBe(IMPOSSIBLE_PID);
    expect(first.rssBytes).toBeNull();
    expect(first.maxRssBytes).toBe(96_000 * 1024);
    expect(first.cpuPercent).toBeNull();
  });

  it("reports a CPU ratio once a window exists (0 for a frozen rusage)", async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));

    const second = await workerVitals(fakeWorker());

    expect(second.cpuPercent).toBe(0);
  });
});

describe("hostMemory", () => {
  it("reports host totals; container fields only when a cgroup exists", async () => {
    const memory = await hostMemory();

    expect(memory.totalBytes).toBeGreaterThan(0);
    expect(memory.freeBytes).toBeGreaterThanOrEqual(0);

    if (memory.containerCurrentBytes !== undefined) {
      expect(memory.containerCurrentBytes).toBeGreaterThan(0);
    }
  });
});
