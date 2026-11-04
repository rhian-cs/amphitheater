import { describe, expect, it } from "vitest";
import type { DesktopAudioApp } from "@amphi/shared/appaudio";
import { createStore } from "../storage";
import {
  audioAppKey,
  resolveAudioSelection,
  shareAudioStorage,
} from "./shareAudio";

const APPS: DesktopAudioApp[] = [
  { pid: 100, name: "firefox", sourceIds: ["80", "81"] },
  { pid: 0, name: "Spotify", sourceIds: ["90"] },
  { pid: 42, name: "electron", sourceIds: ["95"] },
];

describe("audioAppKey", () => {
  it("keys by pid when known, by name otherwise", () => {
    expect(audioAppKey(APPS[0])).toBe("pid:100");
    expect(audioAppKey(APPS[1])).toBe("name:Spotify");
  });
});

describe("resolveAudioSelection", () => {
  it("none and all pass straight through", () => {
    expect(resolveAudioSelection("none", ["pid:100"], APPS)).toEqual({
      mode: "none",
    });
    expect(resolveAudioSelection("all", [], APPS)).toEqual({ mode: "all" });
  });

  it("resolves checked apps against the CURRENT groups", () => {
    // firefox restarted between checking and sharing: its source ids
    // churned, the key didn't.
    const now: DesktopAudioApp[] = [
      { pid: 100, name: "firefox", sourceIds: ["700", "701"] },
    ];
    expect(resolveAudioSelection("pick", ["pid:100"], now)).toEqual({
      mode: "ids",
      ids: ["700", "701"],
    });
  });

  it("spreads across an app's streams and drops vanished apps", () => {
    expect(
      resolveAudioSelection("pick", ["pid:100", "name:Spotify", "pid:666"], APPS),
    ).toEqual({ mode: "ids", ids: ["80", "81", "90"] });
  });

  it("pick with nothing resolvable taps nothing", () => {
    expect(resolveAudioSelection("pick", [], APPS)).toEqual({
      mode: "ids",
      ids: [],
    });
  });
});

describe("shareAudioStorage", () => {
  it("round-trips a choice and falls back to audio-off", () => {
    const storage = new MemoryStorage();
    const store = createStore(shareAudioStorage, storage);

    expect(store.read()).toEqual({ mode: "none", picked: [] });

    store.write({ mode: "pick", picked: ["pid:100"] });
    expect(store.read()).toEqual({ mode: "pick", picked: ["pid:100"] });
  });
});

/** Minimal localStorage stand-in (matches shareProfile.test's). */
class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}
