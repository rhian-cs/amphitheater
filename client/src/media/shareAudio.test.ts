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
  it("resolves checked apps against the CURRENT groups", () => {
    // firefox restarted between checking and sharing: its source ids
    // churned, the key didn't.
    const now: DesktopAudioApp[] = [
      { pid: 100, name: "firefox", sourceIds: ["700", "701"] },
    ];
    expect(resolveAudioSelection(["pid:100"], now)).toEqual({
      mode: "ids",
      ids: ["700", "701"],
    });
  });

  it("spreads across an app's streams and drops vanished apps", () => {
    expect(
      resolveAudioSelection(["pid:100", "name:Spotify", "pid:666"], APPS),
    ).toEqual({ mode: "ids", ids: ["80", "81", "90"] });
  });

  it("nothing checked is no app audio at all", () => {
    expect(resolveAudioSelection([], APPS)).toEqual({ mode: "none" });
  });

  it("skips apps taken by a live stream even when checked (v7: no overlap)", () => {
    // firefox is tapped by stream A; stream B's dialog has firefox
    // and electron checked — only electron rides.
    expect(
      resolveAudioSelection(["pid:100", "pid:42"], APPS, new Set(["pid:100"])),
    ).toEqual({ mode: "ids", ids: ["95"] });

    // Everything checked is taken: no app audio, honestly.
    expect(
      resolveAudioSelection(["pid:100"], APPS, new Set(["pid:100"])),
    ).toEqual({ mode: "none" });
  });
});

describe("shareAudioStorage", () => {
  it("round-trips a choice and falls back to nothing checked", () => {
    const storage = new MemoryStorage();
    const store = createStore(shareAudioStorage, storage);

    expect(store.read()).toEqual({ picked: [] });

    store.write({ picked: ["pid:100"] });
    expect(store.read()).toEqual({ picked: ["pid:100"] });
  });

  it("migrates a v1 pick choice and drops none/all (no checkbox equivalent)", () => {
    const storage = new MemoryStorage();

    // A checked-apps choice from the radio era carries its checks.
    storage.setItem(
      "amphi.shareAudio",
      JSON.stringify({ v: 1, value: { mode: "pick", picked: ["pid:100"] } }),
    );
    expect(createStore(shareAudioStorage, storage).read()).toEqual({
      picked: ["pid:100"],
    });

    // none/all had no durable checks — they start fresh.
    for (const mode of ["none", "all"] as const) {
      storage.setItem(
        "amphi.shareAudio",
        JSON.stringify({ v: 1, value: { mode, picked: ["pid:100"] } }),
      );
      expect(createStore(shareAudioStorage, storage).read()).toEqual({
        picked: [],
      });
    }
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
