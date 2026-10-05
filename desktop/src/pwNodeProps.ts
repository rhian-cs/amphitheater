/**
 * PipeWire node-prop lookup for the audio naming layer (5c). Why it
 * exists: Flatpak'd apps (Discord, Spotify) route audio through the
 * sandbox's pulse proxy, so the pid the addon sees is either 0 or a
 * pid from inside the app's namespace — no /proc entry on the host,
 * and comm resolution dies. The node's own props, set by the app
 * itself, still carry `application.process.binary` ("Discord") —
 * and `pw-dump` is PipeWire's standard introspection tool (~15ms).
 *
 * Absent pw-dump or a parse failure: empty map, one log line, names
 * fall back exactly as before. Never throws.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface NodeBinaryDeps {
  /** Produces pw-dump's stdout — injectable for tests. */
  run?: () => Promise<string>;
  /** Cache lifetime for one dump; default 5 s. */
  ttlMs?: number;
  log?: (message: string) => void;
}

export type NodeBinaryLookup = (
  sourceIds: readonly string[],
) => Promise<Map<string, string>>;

async function runPwDump(): Promise<string> {
  const { stdout } = await execFileAsync("pw-dump", ["Node"], {
    timeout: 2000,
    maxBuffer: 8 * 1024 * 1024,
  });
  return stdout;
}

/** One pw-dump object, narrowed to the two fields we read. */
type DumpEntry = {
  id?: number;
  info?: { props?: Record<string, unknown> };
};

/**
 * Pure: pw-dump's stdout → source id → application.process.binary.
 * Throws on invalid JSON (callers treat that like a failed dump);
 * entries without a numeric id or a string binary are skipped —
 * they are other kinds of nodes, not errors.
 */
export function parseBinaries(stdout: string): Map<string, string> {
  const parsed: unknown = JSON.parse(stdout);
  const binaries = new Map<string, string>();
  if (!Array.isArray(parsed)) return binaries;

  for (const raw of parsed as DumpEntry[]) {
    const binary = raw.info?.props?.["application.process.binary"];
    if (typeof raw.id === "number" && typeof binary === "string") {
      binaries.set(String(raw.id), binary);
    }
  }
  return binaries;
}

/** Cache state for one lookup instance. */
type Cache = {
  at: number;
  data: Map<string, string>;
  warned: boolean;
  pending: Promise<void> | null;
};

async function refreshCache(
  cache: Cache,
  run: () => Promise<string>,
  log: (message: string) => void,
): Promise<void> {
  try {
    cache.data = parseBinaries(await run());
  } catch {
    // Missing pw-dump, timeout, or spawn failure — degrade quietly;
    // the naming layer falls back to self-reports.
    if (!cache.warned) {
      cache.warned = true;
      log("pw-dump unavailable — sandboxed app names fall back");
    }
  } finally {
    cache.pending = null;
    cache.at = Date.now();
  }
}

/**
 * One shared, TTL-cached lookup. Called per sources event with the
 * ids that still need names; concurrent callers share one dump.
 */
export function createNodeBinaryLookup(
  deps: NodeBinaryDeps = {},
): NodeBinaryLookup {
  const run = deps.run ?? runPwDump;
  const ttlMs = deps.ttlMs ?? 5000;
  const log = deps.log ?? ((m: string) => console.log(`[desktop] ${m}`));

  const cache: Cache = {
    at: -Infinity,
    data: new Map(),
    warned: false,
    pending: null,
  };

  const ensureFresh = async (): Promise<void> => {
    if (Date.now() - cache.at < ttlMs) return;
    // Coalesce: whoever arrives first during a dump, everyone waits
    // on that same promise.
    cache.pending ??= refreshCache(cache, run, log);
    await cache.pending;
  };

  return async (sourceIds) => {
    await ensureFresh();
    const found = new Map<string, string>();
    for (const id of sourceIds) {
      const binary = cache.data.get(id);
      if (binary) found.set(id, binary);
    }
    return found;
  };
}
