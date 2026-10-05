import { describe, expect, it } from "vitest";
import { createStore } from "../storage";
import {
  DEFAULT_SHARE_PROFILE_ID,
  SHARE_PROFILES,
  SHARE_PROFILE_IDS,
  isShareProfileId,
  screenCapability,
  shareProfileStorage,
  type ShareProfileId,
} from "./shareProfile";

/** The preset table's own invariants — values are pinned by product decision. */
describe("share profiles", () => {
  it("lists every profile in the table, exactly, best to lowest", () => {
    expect([...SHARE_PROFILE_IDS]).toEqual(Object.keys(SHARE_PROFILES));
    expect(SHARE_PROFILE_IDS).toContain(DEFAULT_SHARE_PROFILE_ID);
  });

  it("keeps every preset physically plausible", () => {
    for (const profile of Object.values(SHARE_PROFILES)) {
      expect(profile.maxBitrate).toBeGreaterThan(0);
      expect(profile.capture.width.ideal).toBeGreaterThan(0);
      expect(profile.capture.height.ideal).toBeGreaterThan(0);
      expect(profile.capture.frameRate.ideal).toBeGreaterThan(0);
    }
  });

  it("guards untrusted ids (localStorage is user-writable)", () => {
    expect(isShareProfileId("1440p30")).toBe(true);
    // Legacy ids are NOT current — the storage migrations map them.
    expect(isShareProfileId("sharp")).toBe(false);
    expect(isShareProfileId("ultra")).toBe(false);
    expect(isShareProfileId(null)).toBe(false);
    expect(isShareProfileId(42)).toBe(false);
  });
});

describe("screen capability", () => {
  it("sees through display scaling via physical pixels", () => {
    // 1080p panel at 150% reports 1280 CSS px — still exactly 1080p.
    expect(
      screenCapability({ width: 1280, height: 720, devicePixelRatio: 1.5 }),
    ).toEqual({ above1080p: false, exactly1080p: true });
  });

  it("marks screens above 1080p (including ultrawide)", () => {
    expect(
      screenCapability({ width: 2560, height: 1440, devicePixelRatio: 1 }),
    ).toEqual({ above1080p: true, exactly1080p: false });

    // 2560x1080 ultrawide: more pixels than 1080p is more pixels.
    expect(
      screenCapability({ width: 2560, height: 1080, devicePixelRatio: 1 }),
    ).toEqual({ above1080p: true, exactly1080p: false });
  });

  it("marks sub-1080p screens as neither", () => {
    expect(
      screenCapability({ width: 1366, height: 768, devicePixelRatio: 1 }),
    ).toEqual({ above1080p: false, exactly1080p: false });
  });
});

/** Minimal storage for migration tests. */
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

describe("share profile storage migrations", () => {
  function storedRead(raw: string): ShareProfileId {
    const storage = new MemoryStorage();

    storage.setItem("amphi.shareProfile", raw);

    return createStore(shareProfileStorage, storage).read();
  }

  it("folds a bare legacy id (v0) into its current equivalent", () => {
    expect(storedRead("sharp")).toBe("1440p30");
    expect(storedRead("balanced")).toBe("1080p30");
    expect(storedRead("motion")).toBe("720p60");
  });

  it("upgrades a v1 envelope around a legacy id to v2", () => {
    expect(storedRead('{"v":1,"value":"balanced"}')).toBe("1080p30");
  });

  it("reads a current v2 envelope as-is", () => {
    expect(storedRead('{"v":2,"value":"720p30"}')).toBe("720p30");
  });

  it("falls back to the default on stored garbage", () => {
    expect(storedRead("ultra")).toBe(DEFAULT_SHARE_PROFILE_ID);
    expect(storedRead('{"v":1,"value":42}')).toBe(DEFAULT_SHARE_PROFILE_ID);
  });
});
