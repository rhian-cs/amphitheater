// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type {
  AppAudioBridge,
  DesktopAudioApp,
  DesktopAudioSelection,
} from "@amphi/shared/appaudio";
import type { LiveShare } from "../../media/useScreenShares";
import { useAppAudioChoice } from "./useAppAudioChoice";

const APPS: DesktopAudioApp[] = [
  { pid: 1, name: "firefox", sourceIds: ["80", "81"] },
  { pid: 2, name: "mpv", sourceIds: ["90"] },
];

/** A bridge whose app list is `apps` from the first push. */
function fakeBridge(apps: DesktopAudioApp[]): AppAudioBridge {
  return {
    getAudioApps: async () => apps,
    refreshAudioApps: async () => apps,
    onAudioApps: (cb) => {
      cb(apps);
      return () => {};
    },
    openAudioTap: () => ({ setHandler: () => {}, close: () => {} }),
  };
}

const STREAM = {} as MediaStream;

/** Live shares tapping the given selections, in order. */
function live(...audio: Array<DesktopAudioSelection | undefined>): LiveShare[] {
  return audio.map((selection, index) => ({
    shareId: `s${index}`,
    stream: STREAM,
    source: "screen",
    audio: selection,
  }));
}

async function renderChoice(
  bridge: AppAudioBridge | null,
  shares: LiveShare[],
) {
  const rendered = renderHook(() => useAppAudioChoice(bridge, shares));

  // The list arrives by push; wait for it so `inUse` is computed
  // against the real apps, not the enumerating seat.
  if (bridge)
    await waitFor(() => expect(rendered.result.current.apps).toEqual(APPS));

  return rendered;
}

describe("useAppAudioChoice (v7: no two streams tap the same app)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("with nothing live, nothing is taken", async () => {
    const { result } = await renderChoice(fakeBridge(APPS), []);

    expect(result.current.inUse).toEqual([]);
  });

  it("an app a live stream taps is taken — and excluded from the next selection", async () => {
    const { result } = await renderChoice(
      fakeBridge(APPS),
      live({ mode: "ids", ids: ["80"] }),
    );

    // Both checked (firefox persists as a pick for later streams) —
    // one toggle per act, as each click is its own render.
    act(() => result.current.toggleApp("pid:1"));
    act(() => result.current.toggleApp("pid:2"));

    expect(result.current.picked).toEqual(["pid:1", "pid:2"]);
    expect(result.current.inUse).toEqual(["pid:1"]);
    // Both of firefox's ids are out, though only one was claimed —
    // the app is the unit, not the stream.
    expect(result.current.selection).toEqual({ mode: "ids", ids: ["90"] });
  });

  it("everything checked and taken is no app audio, honestly", async () => {
    const { result } = await renderChoice(
      fakeBridge(APPS),
      live({ mode: "ids", ids: ["80", "81"] }),
    );

    act(() => result.current.toggleApp("pid:1"));

    expect(result.current.selection).toEqual({ mode: "none" });
  });

  it("a live stream in all mode takes everything", async () => {
    const { result } = await renderChoice(
      fakeBridge(APPS),
      live({ mode: "all" }),
    );

    expect(result.current.inUse).toEqual(["pid:1", "pid:2"]);
  });

  it("taken maps through the CURRENT list — a vanished app claims nothing", async () => {
    // The claimed id belongs to an app that's gone (or churned): no
    // row can be taken by it.
    const { result } = await renderChoice(
      fakeBridge(APPS),
      live({ mode: "ids", ids: ["999"] }),
    );

    expect(result.current.inUse).toEqual([]);
  });

  it("several live streams pool their claims", async () => {
    const { result } = await renderChoice(
      fakeBridge(APPS),
      live({ mode: "ids", ids: ["80"] }, { mode: "ids", ids: ["90"] }),
    );

    expect(result.current.inUse).toEqual(["pid:1", "pid:2"]);
  });

  it("no bridge: no picker, no selection, nothing taken", async () => {
    const { result } = await renderChoice(null, live({ mode: "all" }));

    expect(result.current.apps).toBeNull();
    expect(result.current.selection).toBeUndefined();
    expect(result.current.inUse).toEqual([]);
  });
});
