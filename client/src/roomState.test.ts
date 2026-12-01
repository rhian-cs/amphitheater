// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import type {
  ChatSentMessage,
  PeerView,
  ProducerView,
  WelcomeMessage,
} from "@amphi/shared/protocol";
import { PROTOCOL_VERSION } from "@amphi/shared/protocol";
import {
  MAX_CHAT_ENTRIES,
  applyChatMessage,
  applyClosed,
  applyGaveUp,
  applyPeerDisconnected,
  applyPeerJoined,
  applyPeerLeft,
  applyPeerReconnected,
  applyPeerRenamed,
  applyProducerEvent,
  connectionFromWelcome,
  currentYou,
  emptyChatLog,
  isJoined,
  type RoomConnection,
} from "./roomState";

/**
 * The pure frame→state transitions (useRoomSocket's split, SEC6
 * cleanup): every edge the hook can only reach through a live socket
 * — events before join, close after error, duplicate producer
 * announcements — asserted directly here.
 */

const WELCOME: WelcomeMessage = {
  type: "welcome",
  protocolVersion: PROTOCOL_VERSION,
  you: { id: "aaaa", displayName: "amber-otter", isVisitor: true, connected: true },
  peers: [{ id: "bbbb", displayName: "bold-lynx", isVisitor: false, connected: true }],
  producers: [],
};

function joined(): Extract<RoomConnection, { phase: "joined" }> {
  return connectionFromWelcome(WELCOME);
}

/** Narrows a transition's result for assertions — these tests' happy
 * paths always expect the joined phase, and a throw beats a lie. */
function asJoined(
  connection: RoomConnection,
): Extract<RoomConnection, { phase: "joined" }> {
  if (!isJoined(connection)) throw new Error("expected joined state");

  return connection;
}

const PEER: PeerView = { id: "cccc", displayName: "swift-heron", isVisitor: true, connected: true };

describe("connectionFromWelcome", () => {
  it("takes self identity from the server's view — name and verdict both", () => {
    const state = joined();

    expect(state).toEqual({
      phase: "joined",
      you: "aaaa",
      yourName: "amber-otter",
      isSelfVisitor: true,
      peers: WELCOME.peers,
    });
  });
});

describe("applyPeerJoined", () => {
  it("appends the peer once joined", () => {
    const state = asJoined(applyPeerJoined(joined(), PEER));

    expect(state.peers.map((peer) => peer.id)).toEqual(["bbbb", "cccc"]);
  });

  it("is inert before the join completes — frame-order honesty", () => {
    const connecting: RoomConnection = { phase: "connecting" };

    expect(applyPeerJoined(connecting, PEER)).toBe(connecting);
    expect(applyPeerJoined({ phase: "ended", reason: "room-full" }, PEER)).toEqual(
      { phase: "ended", reason: "room-full" },
    );
  });
});

describe("applyPeerLeft", () => {
  it("drops the peer; unknown ids (races) filter to nothing", () => {
    const state = applyPeerLeft(applyPeerJoined(joined(), PEER), "cccc");

    expect(isJoined(state) && state.peers.map((peer) => peer.id)).toEqual([
      "bbbb",
    ]);

    const unknown = applyPeerLeft(joined(), "zzzz");

    expect(isJoined(unknown) && unknown.peers).toHaveLength(1);
  });
});

describe("applyPeerRenamed", () => {
  it("renames you (the renamer gets the echo too)", () => {
    const state = asJoined(applyPeerRenamed(joined(), "aaaa", "renamed-self"));

    expect(state.yourName).toBe("renamed-self");
    expect(state.peers[0]?.displayName).toBe("bold-lynx");
  });

  it("renames another peer and touches nothing else", () => {
    const state = asJoined(applyPeerRenamed(joined(), "bbbb", "swift-heron"));

    expect(state.yourName).toBe("amber-otter");
    expect(state.peers).toEqual([
      { id: "bbbb", displayName: "swift-heron", isVisitor: false, connected: true },
    ]);
  });

  it("is a no-op (same reference) while not joined", () => {
    const connecting: RoomConnection = { phase: "connecting" };

    expect(applyPeerRenamed(connecting, "aaaa", "x")).toBe(connecting);
  });
});

describe("applyClosed", () => {
  it("keeps a server error — the code is the story", () => {
    const ended: RoomConnection = { phase: "ended", reason: "rate-limited" };

    expect(applyClosed(ended)).toBe(ended);
  });

  it("freezes the joined view under reconnecting (ROOM4)", () => {
    expect(applyClosed(joined())).toEqual({
      phase: "reconnecting",
      joined: {
        you: "aaaa",
        yourName: "amber-otter",
        isSelfVisitor: true,
        peers: [
          { id: "bbbb", displayName: "bold-lynx", isVisitor: false, connected: true },
        ],
      },
    });
  });

  it("reconnects with nothing frozen when dropped mid-handshake", () => {
    expect(applyClosed({ phase: "connecting" })).toEqual({
      phase: "reconnecting",
      joined: null,
    });
  });

  it("is idempotent while already reconnecting (superseded attempts)", () => {
    const reconnecting = applyClosed(joined());

    expect(applyClosed(reconnecting)).toBe(reconnecting);
  });
});

describe("applyGaveUp + currentYou (ROOM4)", () => {
  it("gave-up is the client's own ended verdict, and only once", () => {
    expect(applyGaveUp(applyClosed(joined()))).toEqual({
      phase: "ended",
      reason: "reconnect-timeout",
    });
    expect(applyGaveUp(applyClosed({ phase: "connecting" }))).toEqual({
      phase: "ended",
      reason: "reconnect-timeout",
    });

    const ended: RoomConnection = { phase: "ended", reason: "room-full" };

    expect(applyGaveUp(ended)).toBe(ended);
  });

  it("currentYou holds the seat through a blip, then lets go", () => {
    expect(currentYou(joined())).toBe("aaaa");
    expect(currentYou(applyClosed(joined()))).toBe("aaaa");
    expect(currentYou({ phase: "connecting" })).toBeUndefined();
    expect(currentYou(applyClosed({ phase: "connecting" }))).toBeUndefined();
    expect(
      currentYou({ phase: "ended", reason: "reconnect-timeout" }),
    ).toBeUndefined();
  });
});

describe("peer link transitions (ROOM3 wire, ROOM5 icons)", () => {
  it("disconnected marks just that peer; unknown ids change nothing", () => {
    const dropped = applyPeerDisconnected(joined(), "bbbb");

    expect(dropped).toMatchObject({
      peers: [
        { id: "bbbb", displayName: "bold-lynx", isVisitor: false, connected: false },
      ],
    });

    const untouched = applyPeerDisconnected(joined(), "zzzz");

    expect(isJoined(untouched) && untouched.peers[0]?.connected).toBe(true);
  });

  it("reconnected flips the flag back", () => {
    const dropped = applyPeerDisconnected(joined(), "bbbb");
    const back = applyPeerReconnected(dropped, "bbbb");

    expect(back).toEqual(joined());
  });

  it("is inert outside the joined phase — a frozen roster is rebuilt, not patched", () => {
    const reconnecting = applyClosed(joined());

    expect(applyPeerDisconnected(reconnecting, "bbbb")).toBe(reconnecting);
    expect(applyPeerReconnected(reconnecting, "bbbb")).toBe(reconnecting);
  });
});

describe("applyProducerEvent", () => {
  const VIDEO: ProducerView = {
    peerId: "bbbb",
    shareId: "s1",
    producerId: "p1",
    kind: "video",
  };

  it("adds new shares idempotently — welcome snapshot vs live race", () => {
    const once = applyProducerEvent([], { type: "new", producer: VIDEO });

    expect(once).toEqual([VIDEO]);
    expect(
      applyProducerEvent(once, { type: "new", producer: VIDEO }),
    ).toBe(once);
  });

  it("removes on producer-closed; consumer-closed is inert for tiles", () => {
    const live = applyProducerEvent([], { type: "new", producer: VIDEO });

    expect(
      applyProducerEvent(live, { type: "consumer-closed", consumerId: "c1" }),
    ).toBe(live);
    expect(
      applyProducerEvent(live, { type: "closed", producerId: "p1" }),
    ).toEqual([]);
  });
});

describe("isJoined", () => {
  it("narrows exactly the joined phase", () => {
    expect(isJoined(joined())).toBe(true);
    expect(isJoined({ phase: "connecting" })).toBe(false);
  });
});

describe("chat log (task 13)", () => {
  const message = (text: string, peerId = "bbbb"): ChatSentMessage => ({
    type: "chat-sent",
    peerId,
    displayName: "bold-lynx",
    isVisitor: true,
    text,
    sentAt: 1_000,
  });

  it("starts empty and not cropped", () => {
    expect(emptyChatLog()).toEqual({ entries: [], isCropped: false });
  });

  it("appends in arrival order, each entry the wire fields plus a key", () => {
    const log = applyChatMessage(emptyChatLog(), message("first"));

    expect(log).toEqual({
      entries: [{ ...message("first"), key: 0 }],
      isCropped: false,
    });

    const later = applyChatMessage(log, message("second"), 10);

    expect(later.entries.map((e) => [e.key, e.text])).toEqual([
      [0, "first"],
      [1, "second"],
    ]);
  });

  it("drops the oldest past the cap; keys keep counting — indices would not", () => {
    let log = emptyChatLog();

    for (let i = 0; i < 5; i++) log = applyChatMessage(log, message(`m${i}`), 3);

    expect(log.entries.map((e) => [e.key, e.text])).toEqual([
      [2, "m2"],
      [3, "m3"],
      [4, "m4"],
    ]);
    expect(log.isCropped).toBe(true);
  });

  it("latches isCropped on the first drop — only a reset clears it", () => {
    let log = emptyChatLog();

    log = applyChatMessage(log, message("a"), 2);
    log = applyChatMessage(log, message("b"), 2);
    expect(log.isCropped).toBe(false); // at the cap, not past it

    log = applyChatMessage(log, message("c"), 2);
    expect(log.isCropped).toBe(true);
    expect(log.entries.map((e) => e.text)).toEqual(["b", "c"]);

    log = applyChatMessage(log, message("d"), 2);
    expect(log.isCropped).toBe(true); // and it stays
    expect(emptyChatLog().isCropped).toBe(false);
  });

  it("defaults the cap to MAX_CHAT_ENTRIES", () => {
    let log = emptyChatLog();

    for (let i = 0; i <= MAX_CHAT_ENTRIES; i++) {
      log = applyChatMessage(log, message(`${i}`));
    }

    expect(log.entries).toHaveLength(MAX_CHAT_ENTRIES);
    expect(log.entries[0].key).toBe(1);
    expect(log.entries.at(-1)?.key).toBe(MAX_CHAT_ENTRIES);
    expect(log.isCropped).toBe(true);
  });

  it("is pure — the input log is never touched", () => {
    const before = applyChatMessage(emptyChatLog(), message("a"));
    const snapshot = structuredClone(before);

    applyChatMessage(before, message("b"));

    expect(before).toEqual(snapshot);
  });
});
