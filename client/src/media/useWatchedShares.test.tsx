// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PeerId, ProducerView } from "@amphi/shared/protocol";
import type { WatchTransport } from "./watchClient";
import type { Watcher } from "./watchClient";
import { useWatchedShares } from "./useWatchedShares";

const TRANSPORT: WatchTransport = {
  request: () => Promise.reject(new Error("not used here")),
  send: () => {},
};

/** A watcher double: records calls, plays back watched ids and shares. */
function fakeWatcher(): Watcher {
  const watched = new Set<string>();

  return {
    watch: vi.fn(async (producer: ProducerView) => {
      watched.add(producer.producerId);
    }),
    unwatch: vi.fn((producerId: string) => {
      watched.delete(producerId);
    }),
    get watched() {
      return watched;
    },
    close: vi.fn(() => {
      watched.clear();
    }),
    shares: [],
    subscribe: vi.fn(() => () => {}),
  };
}

type HookProps = {
  you: PeerId | undefined;
  producers: ProducerView[];
};

function renderWatchHook(initial: HookProps) {
  const watcher = fakeWatcher();
  const createWatcherFn = vi.fn(() => watcher);
  const rendered = renderHook(
    ({ you, producers }: HookProps) =>
      useWatchedShares(TRANSPORT, you, producers, createWatcherFn),
    { initialProps: initial },
  );

  return { ...rendered, watcher };
}

const OWN: ProducerView = {
  peerId: "aaaa",
  shareId: "s0",
  producerId: "p0",
  kind: "video",
};
const THEIRS: ProducerView = {
  peerId: "bbbb",
  shareId: "s1",
  producerId: "p1",
  kind: "video",
};

describe("useWatchedShares", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("watches other peers' producers and skips its own", () => {
    const { result, watcher } = renderWatchHook({
      you: "aaaa",
      producers: [OWN, THEIRS],
    });

    expect(watcher.watch).toHaveBeenCalledWith(THEIRS);
    expect(watcher.watch).not.toHaveBeenCalledWith(OWN);
    expect(result.current.shares).toEqual([]);
  });

  it("unwatches producers that leave the room state", () => {
    const { rerender, watcher } = renderWatchHook({
      you: "aaaa",
      producers: [THEIRS],
    });

    rerender({ you: "aaaa", producers: [] });

    expect(watcher.unwatch).toHaveBeenCalledWith("p1");
  });

  it("resets the watcher's plumbing on a fresh identity (ROOM6)", () => {
    // A restart is a fresh join: new peer id, dead recv transport
    // server-side. The watcher must drop its cached device/transport
    // (close) and re-arm from the new producers snapshot.
    const rendered = renderWatchHook({
      you: "aaaa",
      producers: [THEIRS],
    });

    expect(rendered.watcher.watch).toHaveBeenCalledTimes(1);

    // The restart: you changes while producers keep flowing.
    const FRESH = {
      peerId: "cccc",
      shareId: "s2",
      producerId: "p2",
      kind: "video",
    } as const;

    rendered.rerender({ you: "dddd", producers: [FRESH] });

    // close() reset the plumbing (and unwound the old watch)…
    expect(rendered.watcher.close).toHaveBeenCalledTimes(2); // join + fresh
    // …and the loop re-armed against the new snapshot.
    expect(rendered.watcher.watch).toHaveBeenCalledWith(FRESH);

    // A resume keeps the id — and the plumbing with it.
    rendered.rerender({ you: "dddd", producers: [FRESH] });

    expect(rendered.watcher.close).toHaveBeenCalledTimes(2);
  });

  it("closes the watcher when the session is not joined", () => {
    const { rerender, watcher } = renderWatchHook({
      you: "aaaa",
      producers: [THEIRS],
    });

    rerender({ you: undefined, producers: [THEIRS] });

    expect(watcher.close).toHaveBeenCalled();
  });

  it("closes the watcher on unmount", () => {
    const { unmount, watcher } = renderWatchHook({
      you: "aaaa",
      producers: [THEIRS],
    });

    unmount();

    expect(watcher.close).toHaveBeenCalled();
  });
});
