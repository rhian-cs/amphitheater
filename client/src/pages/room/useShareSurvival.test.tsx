// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PeerId } from "@amphi/shared/protocol";
import type { RoomConnection } from "../../roomState";
import type { LiveShare } from "../../media/useScreenShares";
import { useShareSurvival } from "./useShareSurvival";

/** A joined connection for one seat — enough of JoinedView to steer
 * the hook (it only reads `you` off the frozen/joined views). */
function joined(you: PeerId): RoomConnection {
  return {
    phase: "joined",
    you,
    yourName: "amber-otter",
    isSelfVisitor: true,
    peers: [],
  };
}

function reconnecting(you: PeerId): RoomConnection {
  return {
    phase: "reconnecting",
    joined: {
      you,
      yourName: "amber-otter",
      isSelfVisitor: true,
      peers: [],
    },
  };
}

const STREAM = {} as MediaStream;
const NONE: readonly LiveShare[] = [];
const ONE: readonly LiveShare[] = [
  { shareId: "share-1", stream: STREAM, source: "screen" },
];
const TWO: readonly LiveShare[] = [
  ...ONE,
  { shareId: "share-2", stream: STREAM, source: "screen" },
];

type Props = {
  connection: RoomConnection;
  shares: readonly LiveShare[];
};

function renderSurvivalHook(initial: Props) {
  const stopAll = vi.fn();
  const republish = vi.fn().mockResolvedValue(undefined);

  const rendered = renderHook(
    ({ connection, shares }: Props) =>
      useShareSurvival(connection, shares, { stopAll, republish }),
    { initialProps: initial },
  );

  return { ...rendered, stopAll, republish };
}

describe("useShareSurvival", () => {
  it("a terminal end stops every share; a blip does not", () => {
    const run = renderSurvivalHook({ connection: joined("aaaa"), shares: TWO });

    // ROOM4: reconnecting keeps the captures — grace holds the producers.
    run.rerender({ connection: reconnecting("aaaa"), shares: TWO });

    expect(run.stopAll).not.toHaveBeenCalled();

    // Give-up or a server verdict is final: no ghost preview.
    run.rerender({
      connection: { phase: "ended", reason: "reconnect-timeout" },
      shares: TWO,
    });

    expect(run.stopAll).toHaveBeenCalledTimes(1);
  });

  it("re-publishes when a fresh identity arrives while sharing (ROOM6)", () => {
    const run = renderSurvivalHook({ connection: joined("aaaa"), shares: ONE });

    // The restart: blip first (frozen view), then a fresh join.
    run.rerender({ connection: reconnecting("aaaa"), shares: ONE });
    run.rerender({ connection: joined("bbbb"), shares: ONE });

    // Once for the collection — the hook iterates the streams itself.
    expect(run.republish).toHaveBeenCalledTimes(1);
    expect(run.stopAll).not.toHaveBeenCalled();
  });

  it("a resume never re-publishes — same seat, same producers", () => {
    const run = renderSurvivalHook({ connection: joined("aaaa"), shares: ONE });

    run.rerender({ connection: reconnecting("aaaa"), shares: ONE });
    run.rerender({ connection: joined("aaaa"), shares: ONE });

    expect(run.republish).not.toHaveBeenCalled();
  });

  it("a stopped share forgets its seat — the next one records its own", () => {
    const run = renderSurvivalHook({ connection: joined("aaaa"), shares: ONE });

    // Every share stops (and a fresh join happens) before sharing
    // again under the new seat: no republish — nothing carried over.
    run.rerender({ connection: joined("bbbb"), shares: NONE });
    run.rerender({ connection: joined("bbbb"), shares: ONE });

    expect(run.republish).not.toHaveBeenCalled();
  });

  it("a second stream under the same seat never re-publishes", () => {
    const run = renderSurvivalHook({ connection: joined("aaaa"), shares: ONE });

    // The collection grows in place — both published under this seat.
    run.rerender({ connection: joined("aaaa"), shares: TWO });

    expect(run.republish).not.toHaveBeenCalled();
  });

  it("one of two streams stopping keeps the seat — the survivor still re-publishes on a fresh identity", () => {
    const run = renderSurvivalHook({ connection: joined("aaaa"), shares: TWO });

    run.rerender({ connection: joined("aaaa"), shares: ONE });
    run.rerender({ connection: joined("bbbb"), shares: ONE });

    expect(run.republish).toHaveBeenCalledTimes(1);
  });
});
