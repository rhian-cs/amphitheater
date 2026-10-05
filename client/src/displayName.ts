import { generateDisplayName, isValidDisplayName } from "@amphi/shared/names";
import { createStore, type StorageDeclaration } from "./storage";

/**
 * The guest identity for this browser: whatever is stored, or a
 * freshly minted adjective-noun name. Stored garbage (tampering, old
 * formats) is regenerated, never trusted — the server validates
 * anyway. v0 was a bare string (pre-storage-layer); the wrap
 * migration validates it.
 */
const displayNameDeclaration: StorageDeclaration<string> = {
  key: "amphi.displayName",
  entry: {
    version: 1,
    fallback: "",
    migrations: [
      (raw) => {
        if (typeof raw === "string" && isValidDisplayName(raw)) return raw;

        throw new Error("stored display name is invalid");
      },
    ],
  },
};

export function ensureDisplayName(storage?: Storage): string {
  const store = createStore(displayNameDeclaration, storage ?? undefined);

  const stored = store.read();

  // "" is the entry's fallback: nothing usable was stored.
  if (stored !== "") return stored;

  const name = generateDisplayName();

  store.write(name);

  return name;
}

/** Test/escape hatch: forgets the stored identity. */
export function forgetDisplayName(storage?: Storage): void {
  createStore(displayNameDeclaration, storage ?? undefined).remove();
}
