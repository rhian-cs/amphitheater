import { describe, expect, it, vi } from "vitest";
import { createNodeBinaryLookup } from "../src/pwNodeProps.js";

function dump(entries: unknown[]): string {
  return JSON.stringify(entries);
}

const DISCORD_NODES = [
  {
    id: 131,
    info: { props: { "application.process.binary": "Discord" } },
  },
  {
    id: 67,
    info: { props: { "application.name": "Spotify" } }, // no binary
  },
];

describe("createNodeBinaryLookup", () => {
  it("maps source ids to application.process.binary", async () => {
    const run = vi.fn(async () => dump(DISCORD_NODES));
    const lookup = createNodeBinaryLookup({ run });

    const found = await lookup(["131", "67"]);
    expect(found.get("131")).toBe("Discord");
    expect(found.has("67")).toBe(false); // no binary prop → no entry
  });

  it("shares one dump across concurrent callers, then re-dumps after the TTL", async () => {
    const run = vi.fn(async () => dump(DISCORD_NODES));
    const lookup = createNodeBinaryLookup({ run, ttlMs: 5 });

    await Promise.all([lookup(["131"]), lookup(["131"])]);
    expect(run).toHaveBeenCalledTimes(1);

    // Real clock, tiny TTL: the cache expiry is what's under test.
    await new Promise((r) => setTimeout(r, 10));
    await lookup(["131"]);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("degrades to an empty map when pw-dump is missing or junk", async () => {
    const log = vi.fn();
    const boom = createNodeBinaryLookup({
      run: () => Promise.reject(new Error("ENOENT")),
      log,
    });
    expect((await boom(["131"])).size).toBe(0);

    const junk = createNodeBinaryLookup({
      run: async () => "not json",
      log,
    });
    expect((await junk(["131"])).size).toBe(0);
    // One warning PER LOOKUP INSTANCE, never per failure.
    expect(log).toHaveBeenCalledTimes(2);
  });
});
