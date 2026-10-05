import { describe, expect, it, vi } from "vitest";
import { createStore, type StorageDeclaration } from "./storage";

/** Minimal in-memory Storage — what tests inject instead of jsdom's real one. */
class MemoryStorage implements Storage {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

/**
 * A test-only schema with TWO migrations: exercises the whole chain,
 * not just the v0 wrap the real keys currently need.
 */
const testDeclaration: StorageDeclaration<string> = {
  key: "test.chain",
  entry: {
    version: 2,
    fallback: "fallback",
    migrations: [
      (raw) => (typeof raw === "string" ? raw : throwInvalid(raw)),
      (raw) =>
        typeof raw === "string" ? raw.toUpperCase() : throwInvalid(raw),
    ],
  },
};

function throwInvalid(raw: unknown): never {
  throw new Error(`invalid stored value: ${String(raw)}`);
}

describe("versioned storage", () => {
  it("round-trips a value inside a versioned envelope", () => {
    const storage = new MemoryStorage();
    const store = createStore(testDeclaration, storage);

    store.write("hello");

    expect(storage.getItem("test.chain")).toBe('{"v":2,"value":"hello"}');
    expect(store.read()).toBe("hello");
  });

  it("reads a bare pre-layer value by running the v0 wrap migration", () => {
    const storage = new MemoryStorage();

    // The pre-layer formats stored raw strings — JSON-quoted…
    storage.setItem("test.chain", '"hello"');

    const store = createStore(testDeclaration, storage);

    expect(store.read()).toBe("HELLO");

    // …and plain unquoted (JSON.parse throws; still v0, as it sits).
    storage.setItem("test.chain", "hello");

    expect(store.read()).toBe("HELLO");
  });

  it("runs the full migration chain across stored versions", () => {
    const storage = new MemoryStorage();
    const store = createStore(testDeclaration, storage);

    // An old envelope at v1 (wrapped, but pre-uppercase era).
    storage.setItem("test.chain", '{"v":1,"value":"hello"}');

    expect(store.read()).toBe("HELLO");
  });

  it("falls back on stored garbage of the wrong type", () => {
    const storage = new MemoryStorage();

    // With v0 meaning "raw value as it sits", string-shaped schemas
    // can't distinguish "corrupt" strings from legacy ones — but a
    // bare non-string (here a number) is rejected by the chain.
    storage.setItem("test.chain", "42");

    expect(createStore(testDeclaration, storage).read()).toBe("fallback");
  });

  it("falls back on a future version (downgraded app)", () => {
    const storage = new MemoryStorage();

    storage.setItem("test.chain", '{"v":99,"value":"hello"}');

    expect(createStore(testDeclaration, storage).read()).toBe("fallback");
  });

  it("falls back when a migration rejects the stored shape", () => {
    const storage = new MemoryStorage();

    storage.setItem("test.chain", '{"v":1,"value":42}');

    expect(createStore(testDeclaration, storage).read()).toBe("fallback");
  });

  it("falls back when a migration step is missing (programming error)", () => {
    const declaration: StorageDeclaration<string> = {
      key: "test.gap",
      entry: { version: 3, fallback: "fallback" },
    };
    const storage = new MemoryStorage();

    storage.setItem("test.gap", '{"v":1,"value":"x"}');

    expect(createStore(declaration, storage).read()).toBe("fallback");
  });

  it("reads fallback with no storage at all (locked-down context)", () => {
    const store = createStore(testDeclaration, null);

    expect(store.read()).toBe("fallback");

    // Writes are dropped, not thrown.
    store.write("x");
  });

  it("warns instead of throwing when writes fail (private mode, quota)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const storage = new MemoryStorage();

    storage.setItem = () => {
      throw new Error("quota");
    };

    const store = createStore(testDeclaration, storage);

    expect(() => store.write("x")).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();

    warn.mockRestore();
  });

  it("forgets the stored value", () => {
    const storage = new MemoryStorage();
    const store = createStore(testDeclaration, storage);

    store.write("hello");
    store.remove();

    expect(store.read()).toBe("fallback");
  });
});
