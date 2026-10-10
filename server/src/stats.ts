import { readFile } from "node:fs/promises";
import { freemem, totalmem } from "node:os";
import type { Worker } from "mediasoup/types";

/**
 * Server vitals for the admin pane (9b, phase 1: memory/CPU/uptime),
 * ported from the predecessor's collectors and trimmed. Everything
 * here is a pure function or a fixed-path read-only file read — no
 * child_process, no user-influenced input anywhere in the path, so
 * the stats surface cannot become an execution surface. Expected
 * absences (/proc off-Linux, no cgroup v2) silently yield undefined;
 * unexpected failures are the caller's to log.
 *
 * Units discipline: every memory field is BYTES at this boundary.
 * The sources disagree — getrusage ru_maxrss is KB on Linux,
 * /proc/<pid>/statm is pages, cgroup files and memoryUsage() are
 * bytes — and are converted here, exactly once.
 *
 * CPU-% semantics: module state keeps the previous sample; each read
 * reports usage over the window since the previous read. With the
 * pane polling every 5 s that is "CPU over the last poll window".
 * Two panes polling halve each window but the ratio self-normalizes
 * — correct by construction. The first read after boot has no window
 * → null.
 */

/** Boot time for uptime; this module loads with the app's composition. */
export const STARTED_AT_MS = Date.now();

/** Deployment hosts and dev boxes are 4 KiB-page Linux — statm's
 *  page counts convert with this. */
const PAGE_SIZE = 4096;

// ---- pure parsers (unit-tested; the safety core) --------------------------

/** /proc/<pid>/statm line: "size resident shared text lib data dt", all
 *  in pages. Returns CURRENT resident bytes, undefined for anything
 *  else — digits-only regex, kernel-generated content only. */
export function parseStatm(text: string): number | undefined {
  const match = /^(\d+) (\d+)/.exec(text.trim());

  if (!match) return undefined;

  const sizePages = Number(match[1]);
  const residentPages = Number(match[2]);
  const isWellFormed =
    Number.isSafeInteger(sizePages) &&
    Number.isSafeInteger(residentPages) &&
    residentPages >= 0;

  return isWellFormed ? residentPages * PAGE_SIZE : undefined;
}

/** cgroup v2 memory files: a byte count, or the literal "max" (= the
 *  group has no limit, e.g. a Docker container without --memory).
 *  Returns undefined for anything unparseable. */
export function parseCgroupBytes(text: string): number | null | undefined {
  const trimmed = text.trim();

  if (trimmed === "max") return null;
  if (!/^\d+$/.test(trimmed)) return undefined;

  const bytes = Number(trimmed);

  return Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : undefined;
}

// ---- Node process ---------------------------------------------------------

export type ProcessVitals = {
  rssBytes: number;
  maxRssBytes: number;
  cpuPercent: number | null;
};

let lastProcessSample:
  | { userMs: number; sysMs: number; wallMs: number }
  | undefined;

export function processVitals(): ProcessVitals {
  const memory = process.memoryUsage();
  const usage = process.cpuUsage();
  const userMs = usage.user / 1000;
  const sysMs = usage.system / 1000;
  const wallMs = Date.now();

  let cpuPercent: number | null = null;

  if (lastProcessSample) {
    const elapsedMs = Math.max(1, wallMs - lastProcessSample.wallMs);
    const usedMs =
      userMs - lastProcessSample.userMs + (sysMs - lastProcessSample.sysMs);

    if (usedMs >= 0) {
      cpuPercent = Math.round((usedMs / elapsedMs) * 1000) / 10;
    }
  }

  lastProcessSample = { userMs, sysMs, wallMs };

  return {
    rssBytes: memory.rss,
    // resourceUsage().maxRSS is KB on Linux (bytes on macOS dev —
    // accepted skew, documented here once).
    maxRssBytes: process.resourceUsage().maxRSS * 1024,
    cpuPercent,
  };
}

// ---- mediasoup worker subprocess -------------------------------------------

export type WorkerVitals = {
  pid: number;
  rssBytes: number | null;
  maxRssBytes: number;
  cpuPercent: number | null;
};

let lastWorkerSample:
  | { userMs: number; sysMs: number; wallMs: number }
  | undefined;

/** getrusage of the mediasoup C++ worker via its IPC — ru_utime/ru_stime
 *  are cumulative ms, ru_maxrss is KB on Linux. Current resident size
 *  needs /proc (null off-Linux; the peak still shows). */
export async function workerVitals(worker: Worker): Promise<WorkerVitals> {
  const usage = await worker.getResourceUsage();
  const userMs = usage.ru_utime;
  const sysMs = usage.ru_stime;
  const wallMs = Date.now();

  let cpuPercent: number | null = null;

  if (lastWorkerSample) {
    const elapsedMs = Math.max(1, wallMs - lastWorkerSample.wallMs);
    const usedMs =
      userMs - lastWorkerSample.userMs + (sysMs - lastWorkerSample.sysMs);

    if (usedMs >= 0) {
      cpuPercent = Math.round((usedMs / elapsedMs) * 1000) / 10;
    }
  }

  lastWorkerSample = { userMs, sysMs, wallMs };

  const residentPages = await currentRssByPid(worker.pid);

  return {
    pid: worker.pid,
    rssBytes: residentPages ?? null,
    maxRssBytes: usage.ru_maxrss * 1024,
    cpuPercent,
  };
}

async function currentRssByPid(pid: number): Promise<number | undefined> {
  try {
    return parseStatm(await readFile(`/proc/${pid}/statm`, "utf8"));
  } catch {
    return undefined; // no /proc (macOS dev) or the pid just died
  }
}

// ---- host / container memory -------------------------------------------------

export type HostMemory = {
  totalBytes: number;
  freeBytes: number;
  containerCurrentBytes?: number;
  containerMaxBytes?: number | null;
};

async function readCgroup(
  file: "memory.current" | "memory.max",
): Promise<number | null | undefined> {
  try {
    return parseCgroupBytes(
      await readFile(`/sys/fs/cgroup/${file}`, "utf8"),
    );
  } catch {
    return undefined; // fixed literal paths; absence is normal
  }
}

/** os.* is NOT container-aware (it reports the host); when a cgroup v2
 *  is mounted, its files are the truth about the container's budget. */
export async function hostMemory(): Promise<HostMemory> {
  const out: HostMemory = { totalBytes: totalmem(), freeBytes: freemem() };

  const current = await readCgroup("memory.current");

  if (typeof current === "number") out.containerCurrentBytes = current;

  const max = await readCgroup("memory.max");

  if (max !== undefined) out.containerMaxBytes = max;

  return out;
}
