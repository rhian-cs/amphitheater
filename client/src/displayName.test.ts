import { describe, expect, it } from "vitest";
import { ensureDisplayName, forgetDisplayName } from "./displayName";

/** Structurally satisfies the Pick<Storage> the module asks for. */
function memoryStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> & {
  dump: Map<string, string>;
} {
  const dump = new Map<string, string>();

  return {
    dump,
    getItem: (key) => dump.get(key) ?? null,
    setItem: (key, value) => void dump.set(key, value),
    removeItem: (key) => void dump.delete(key),
  };
}

describe("ensureDisplayName", () => {
  it("reuses a stored valid name as-is", () => {
    const storage = memoryStorage();

    storage.setItem("amphi.displayName", "stored-name");

    expect(ensureDisplayName(storage)).toBe("stored-name");
    expect(storage.dump.size).toBe(1);
  });

  it("mints and persists an adjective-noun name when nothing is stored", () => {
    const storage = memoryStorage();
    const minted = ensureDisplayName(storage);

    expect(minted).toMatch(/^[a-z]+-[a-z]+$/);
    expect(storage.dump.get("amphi.displayName")).toBe(minted);
  });

  it("regenerates over stored garbage instead of trusting it", () => {
    const storage = memoryStorage();

    storage.setItem("amphi.displayName", "tampered \u0007 junk");

    const minted = ensureDisplayName(storage);

    expect(minted).toMatch(/^[a-z]+-[a-z]+$/);
    expect(storage.dump.get("amphi.displayName")).toBe(minted);
  });

  it("forgetDisplayName clears the slot", () => {
    const storage = memoryStorage();

    ensureDisplayName(storage);
    forgetDisplayName(storage);

    expect(storage.dump.has("amphi.displayName")).toBe(false);
  });
});
