import {
  accountWireName,
  generateDisplayName,
  isValidDisplayName,
} from "@amphi/shared/names";
import { createStore, type StorageDeclaration } from "./storage";
/**
 * The guest identity: whatever is stored, or a freshly minted
 * adjective-noun name. Stored garbage (tampering, old formats) is
 * regenerated, never trusted — the server validates anyway. v0 was a
 * bare string (pre-storage-layer); the wrap migration validates it.
 * The key is the historical bare one — browser storage is already
 * scoped by origin, so no namespacing is needed (the desktop
 * shell's per-instance namespacing died with it, DR3).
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

function nameStore(storage?: Storage) {
  return createStore(displayNameDeclaration, storage ?? undefined);
}

export function ensureDisplayName(storage?: Storage): string {
  const store = nameStore(storage);

  const stored = store.read();

  // "" is the entry's fallback: nothing usable was stored.
  if (stored !== "") return stored;

  const name = generateDisplayName();

  store.write(name);

  return name;
}

/** Test/escape hatch: forgets the stored identity. */
export function forgetDisplayName(storage?: Storage): void {
  nameStore(storage).remove();
}

/* ---- the account name ---------------------------------------------- */

/** The name an account joins a room under: the shared wire rule
 * (audit L3 — `accountWireName` in @amphi/shared/names), kept here as
 * the client's historical entry point. The SERVER stamps token joins
 * with the same rule; this only pre-fills what the client sends. */
export function accountDisplayName(
  name: string,
  username: string,
): string | null {
  return accountWireName(name, username);
}

/** Persist the identity for this instance (Settings page). */
export function storeDisplayName(name: string, storage?: Storage): void {
  nameStore(storage).write(name);
}

/* ---- the rename announcement (D1) ---------------------------------- */

/** The navbar pencil owns renaming now; a live room listens for this
 * window event to keep the server-side name in step — without it the
 * roster would go stale until the next join. */
export const DISPLAY_NAME_CHANGED_EVENT = "amphi:display-name-changed";

export function announceDisplayNameChanged(name: string): void {
  window.dispatchEvent(
    new CustomEvent(DISPLAY_NAME_CHANGED_EVENT, { detail: name }),
  );
}
