// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PeerId } from "@amphi/shared/protocol";
import type { RoomConnection } from "../../roomState";
import type { ScreenShareState } from "../../media/useScreenShare";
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

const IDLE: ScreenShareState = { phase: "idle" };
const SHARING: ScreenShareState = { phase: "sharing", stream: {} as never };

type Props = {
  connection: RoomConnection;
  share: ScreenShareState;
};

function renderSurvivalHook(initial: Props) {
  const stop = vi.fn();
  const republish = vi.fn().mockResolvedValue(undefined);

  const rendered = renderHook(
    ({ connection, share }: Props) =>
      useShareSurvival(connection, share, { stop, republish }),
    { initialProps: initial },
  );

  return { ...rendered, stop, republish };
}

describe("useShareSurvival", () => {
  it("a terminal end stops the share; a blip does not", () => {
    const run = renderSurvivalHook({
      connection: joined("aaaa"),
      share: SHARING,
    });

    // ROOM4: reconnecting keeps the capture — grace holds the producers.
    run.rerender({ connection: reconnecting("aaaa"), share: SHARING });

    expect(run.stop).not.toHaveBeenCalled();

    // Give-up or a server verdict is final: no ghost preview.
    run.rerender({
      connection: { phase: "ended", reason: "reconnect-timeout" },
      share: SHARING,
    });

    expect(run.stop).toHaveBeenCalledTimes(1);
  });

  it("re-publishes when a fresh identity arrives while sharing (ROOM6)", () => {
    const run = renderSurvivalHook({
      connection: joined("aaaa"),
      share: SHARING,
    });

    // The restart: blip first (frozen view), then a fresh join.
    run.rerender({ connection: reconnecting("aaaa"), share: SHARING });
    run.rerender({ connection: joined("bbbb"), share: SHARING });

    expect(run.republish).toHaveBeenCalledTimes(1);
    expect(run.stop).not.toHaveBeenCalled();
  });

  it("a resume never re-publishes — same seat, same producers", () => {
    const run = renderSurvivalHook({
      connection: joined("aaaa"),
      share: SHARING,
    });

    run.rerender({ connection: reconnecting("aaaa"), share: SHARING });
    run.rerender({ connection: joined("aaaa"), share: SHARING });

    expect(run.republish).not.toHaveBeenCalled();
  });

  it("a stopped share forgets its seat — the next one records its own", () => {
    const run = renderSurvivalHook({
      connection: joined("aaaa"),
      share: SHARING,
    });

    // Share stops (and a fresh join happens) before sharing again
    // under the new seat: no republish — nothing carried over.
    run.rerender({ connection: joined("bbbb"), share: IDLE });
    run.rerender({ connection: joined("bbbb"), share: SHARING });

    expect(run.republish).not.toHaveBeenCalled();
  });
});
