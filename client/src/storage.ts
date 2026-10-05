/**
 * Versioned browser persistence layer.
 *
 * One envelope per key: { v, value }. Reads never throw and never
 * trust — corrupt JSON, a FUTURE version (the app was downgraded), or
 * a failing migration all land on the entry's fallback. Migrations
 * are an ordered chain: index i upgrades version i+1 to version i+2,
 * and version 0 means "a pre-layer bare value" (real users already
 * have bare strings under these keys). A missing step is a
 * programming error and reads as fallback, loudly.
 */

export type StorageEntry<T> = {
  /** Current envelope version; bump when the stored shape changes. */
  version: number;
  /** What a read falls back to when nothing usable is stored. */
  fallback: T;
  /** migrations[i] upgrades version i+1 → i+2 (index 0 wraps v0). */
  migrations?: readonly ((previous: unknown) => unknown)[];
};

/** A key plus its versioned schema — declared by the owning domain. */
export type StorageDeclaration<T> = {
  key: string;
  entry: StorageEntry<T>;
};
export type Store<T> = {
  read(): T;
  write(value: T): void;
  /** Test/escape hatch: forgets the stored value. */
  remove(): void;
};

/** localStorage access itself can throw in locked-down contexts. */
export function safeLocalStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function isEnvelope(parsed: unknown): parsed is { v: number; value: unknown } {
  return (
    typeof parsed === "object" &&
    parsed !== null &&
    typeof (parsed as { v?: unknown }).v === "number" &&
    "value" in parsed
  );
}

export function createStore<T>(
  declaration: StorageDeclaration<T>,
  storage: Storage | null = safeLocalStorage(),
): Store<T> {
  const { key, entry } = declaration;

  /** Upgrades a parsed value (envelope or bare v0) to current shape. */
  function upgrade(parsed: unknown): T {
    let version = 0;
    let value: unknown = parsed;

    if (isEnvelope(parsed)) {
      version = parsed.v;
      value = parsed.value;
    }

    // A newer envelope than this build knows: reading it would need
    // time travel — fall back rather than guess at the shape.
    if (version > entry.version) return entry.fallback;

    const migrations = entry.migrations ?? [];

    while (version < entry.version) {
      const step = migrations[version];

      if (!step) throw new Error(`missing migration to v${version + 1}`);

      value = step(value);
      version += 1;
    }

    return value as T;
  }

  return {
    read() {
      try {
        const raw = storage?.getItem(key);

        if (raw === null || raw === undefined) return entry.fallback;

        // Not an envelope → version 0, exactly as it sits. That
        // includes values that fail to parse as JSON at all: the
        // pre-layer formats stored raw strings, never JSON.
        let parsed: unknown;

        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = raw;
        }

        return upgrade(parsed);
      } catch {
        return entry.fallback;
      }
    },

    write(value: T) {
      try {
        storage?.setItem(key, JSON.stringify({ v: entry.version, value }));
      } catch (err) {
        // Private mode/quota — persistence is best-effort, never fatal.
        console.warn("storage write failed", key, err);
      }
    },

    remove() {
      try {
        storage?.removeItem(key);
      } catch {
        // Same deal — best-effort.
      }
    },
  };
}
