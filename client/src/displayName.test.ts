// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { DesktopBridge as Bridge } from "@amphi/shared/desktop";
import { MAX_DISPLAY_NAME_LENGTH } from "@amphi/shared/names";
import { fakeDesktopBridge } from "./testing/fakeDesktopBridge";
import {
  accountDisplayName,
  ensureDisplayName,
  forgetDisplayName,
  storeDisplayName,
} from "./displayName";
import { clearInstance, setInstance } from "./instance";

/** Full in-memory Storage — the layer takes Storage, not a Pick of it. */
function memoryStorage(): Storage & { dump: Map<string, string> } {
  const dump = new Map<string, string>();

  return {
    dump,
    get length() {
      return dump.size;
    },
    clear: () => void dump.clear(),
    getItem: (key) => dump.get(key) ?? null,
    key: (index) => [...dump.keys()][index] ?? null,
    removeItem: (key) => void dump.delete(key),
    setItem: (key, value) => void dump.set(key, value),
  };
}

describe("ensureDisplayName", () => {
  it("reuses a stored valid name as-is", () => {
    const storage = memoryStorage();

    // Current format: the versioned envelope.
    storage.setItem("amphi.displayName", '{"v":1,"value":"stored-name"}');

    expect(ensureDisplayName(storage)).toBe("stored-name");
    expect(storage.dump.size).toBe(1);
  });

  it("reads a pre-layer bare name (v0) via the wrap migration", () => {
    const storage = memoryStorage();

    storage.setItem("amphi.displayName", '"old-format-name"');

    expect(ensureDisplayName(storage)).toBe("old-format-name");
  });

  it("mints and persists an adjective-noun name when nothing is stored", () => {
    const storage = memoryStorage();
    const minted = ensureDisplayName(storage);

    expect(minted).toMatch(/^[a-z]+-[a-z]+$/);
    expect(storage.dump.get("amphi.displayName")).toBe(
      `{"v":1,"value":"${minted}"}`,
    );
  });

  it("regenerates over stored garbage instead of trusting it", () => {
    const storage = memoryStorage();

    storage.setItem("amphi.displayName", "tampered \u0007 junk");

    const minted = ensureDisplayName(storage);

    expect(minted).toMatch(/^[a-z]+-[a-z]+$/);
    expect(storage.dump.get("amphi.displayName")).toBe(
      `{"v":1,"value":"${minted}"}`,
    );
  });

  it("regenerates over a name the v0 migration rejects", () => {
    const storage = memoryStorage();

    // Valid chars but untrimmed — isValidDisplayName says no.
    storage.setItem("amphi.displayName", '"  padded  "');

    expect(ensureDisplayName(storage)).toMatch(/^[a-z]+-[a-z]+$/);
  });

  it("forgetDisplayName clears the slot", () => {
    const storage = memoryStorage();

    ensureDisplayName(storage);
    forgetDisplayName(storage);

    expect(storage.dump.has("amphi.displayName")).toBe(false);
  });
});

describe("per-instance identity (desktop shell)", () => {
  const DESKTOP: Bridge = fakeDesktopBridge();

  afterEach(() => {
    delete (window as { amphiDesktop?: Bridge }).amphiDesktop;
    clearInstance();
  });

  it("namespaces the stored name under the instance origin", () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    setInstance("https://a.example");

    const storage = memoryStorage();

    storeDisplayName("bold-heron", storage);
    expect(storage.dump.has("amphi.displayName.https://a.example")).toBe(true);
    expect(ensureDisplayName(storage)).toBe("bold-heron");
  });

  it("keeps instances independent — switching switches identity", () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    setInstance("https://a.example");

    const storage = memoryStorage();

    storeDisplayName("bold-heron", storage);

    setInstance("https://b.example");

    expect(ensureDisplayName(storage)).not.toBe("bold-heron");
    // The first instance's identity is still there, untouched.
    expect(
      JSON.parse(storage.dump.get("amphi.displayName.https://a.example")!)
        .value,
    ).toBe("bold-heron");
  });
});

describe("accountDisplayName", () => {
  it("prefers the account's display name when it fits the wire rules", () => {
    expect(accountDisplayName("Admin", "admin")).toBe("Admin");
  });

  it("falls back to the username when the name can't cross the wire", () => {
    const overlong = "a".repeat(MAX_DISPLAY_NAME_LENGTH + 1);

    expect(accountDisplayName(overlong, "admin")).toBe("admin");
  });

  it("returns null when neither is usable — the guest identity stands", () => {
    expect(accountDisplayName("", "")).toBeNull();
  });
});
