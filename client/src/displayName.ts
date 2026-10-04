import { generateDisplayName, isValidDisplayName } from "@amphi/shared/names";

/** localStorage key for this browser instance's persistent guest identity. */
const DISPLAY_NAME_STORAGE_KEY = "amphi.displayName";

/**
 * The guest identity for this browser: whatever is stored, or a freshly
 * minted adjective-noun name. Stored garbage (tampering, old formats) is
 * regenerated, never trusted — the server validates anyway.
 */
export function ensureDisplayName(
  storage: Pick<Storage, "getItem" | "setItem"> = globalThis.localStorage,
): string {
  const stored = storage.getItem(DISPLAY_NAME_STORAGE_KEY);

  if (stored !== null && isValidDisplayName(stored)) return stored;

  const name = generateDisplayName();

  storage.setItem(DISPLAY_NAME_STORAGE_KEY, name);

  return name;
}

/** Test/escape hatch: forgets the stored identity. */
export function forgetDisplayName(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = globalThis.localStorage,
): void {
  storage.removeItem(DISPLAY_NAME_STORAGE_KEY);
}
