// @vitest-environment jsdom
import {
  act,
  cleanup,
  renderHook,
  type RenderHookResult,
} from "@testing-library/react";
import type { ChatSentMessage } from "@amphi/shared/protocol";
import { PROTOCOL_VERSION } from "@amphi/shared/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetDisplayName } from "./displayName";
import { FAKE_WEBSOCKET, FakeWebSocket } from "./testing/fakeWebSocket";
import { useRoomSocket, type RoomSession } from "./useRoomSocket";

const ROOM_ID = "0123456789abcdef";

/** A relayed chat message as the server stamps it (task 13). */
const CHAT_SENT: ChatSentMessage = {
  type: "chat-sent",
  peerId: "bbbb",
  displayName: "bold-lynx",
  isVisitor: true,
  text: "hello",
  sentAt: 1_000,
};

const sessionState = {
  isPending: false,
  user: null as { username: string; name: string; role: string } | null,
};

vi.mock("./auth", () => ({
  useSessionUser: () => sessionState,
}));

beforeEach(() => {
  forgetDisplayName();
  localStorage.setItem("amphi.displayName", "amber-otter");
});

// vitest runs without globals, so RTL's auto-cleanup never registers —
// without this, every test's hook (and its pagehide listener) leaks
// into the next (found when ROOM4b's leave beacon fired N times for
// one dispatch).
afterEach(() => {
  cleanup();
  FakeWebSocket.instances.length = 0;
  forgetDisplayName();
  sessionState.isPending = false;
  sessionState.user = null;
});

function renderRoomHook(): RenderHookResult<RoomSession, undefined> {
  return renderHook(() => useRoomSocket(ROOM_ID, FAKE_WEBSOCKET));
}

function lastSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1);

  if (!socket) throw new Error("no socket was created");

  return socket;
}

/** Drives the fake socket through join and returns the welcome-d state. */
function join(socket: FakeWebSocket, serverName = "amber-otter"): void {
  socket.open();
  socket.receive({
    type: "welcome",
    protocolVersion: PROTOCOL_VERSION,
    you: { id: "aaaa", displayName: serverName, isVisitor: true, connected: true },
    peers: [{ id: "bbbb", displayName: "bold-lynx", isVisitor: true, connected: true }],
    producers: [],
    // The real server always hands one over (ROOM3) — the leave
    // beacon's authority rides on it (ROOM4b).
    resumeToken: "seat-token-1",
  });
}

describe("useRoomSocket", () => {
  it("joins under the stored guest identity when no session", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => join(socket));

    expect(socket.sent[0]).toBe(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "amber-otter",
      }),
    );
    expect(result.current.connection).toEqual({
      phase: "joined",
      you: "aaaa",
      yourName: "amber-otter",
      isSelfVisitor: true,
      peers: [{ id: "bbbb", displayName: "bold-lynx", isVisitor: true, connected: true }],
    });

    act(() =>
      socket.receive({
        type: "peer-joined",
        peer: { id: "cccc", displayName: "swift-heron", isVisitor: true, connected: true },
      }),
    );

    expect(result.current.connection).toMatchObject({
      peers: [
        { id: "bbbb", displayName: "bold-lynx" },
        { id: "cccc", displayName: "swift-heron" },
      ],
    });

    act(() => socket.receive({ type: "peer-left", peerId: "bbbb" }));

    expect(result.current.connection).toMatchObject({
      peers: [{ id: "cccc", displayName: "swift-heron" }],
    });
  });

  it("applies renames to others and to you", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => join(socket));

    act(() =>
      socket.receive({
        type: "peer-renamed",
        peerId: "bbbb",
        displayName: "swift-heron",
      }),
    );
    expect(result.current.connection).toMatchObject({
      peers: [{ id: "bbbb", displayName: "swift-heron" }],
    });

    act(() =>
      socket.receive({
        type: "peer-renamed",
        peerId: "aaaa",
        displayName: "renamed-self",
      }),
    );
    expect(result.current.connection).toMatchObject({
      you: "aaaa",
      yourName: "renamed-self",
    });
  });

  it("sends renames over the socket when joined", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => join(socket));
    act(() => result.current.rename("bold-lynx"));

    expect(socket.sent.at(-1)).toBe(
      JSON.stringify({ type: "rename", displayName: "bold-lynx" }),
    );
  });

  it("collects chat into the log and sends chat over the socket (task 13)", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => join(socket));

    expect(result.current.chatLog).toEqual({ entries: [], isCropped: false });

    act(() => socket.receive(CHAT_SENT));
    act(() =>
      socket.receive({
        ...CHAT_SENT,
        peerId: "aaaa",
        displayName: "amber-otter",
        text: "mine, echoed back",
      }),
    );

    expect(
      result.current.chatLog.entries.map((e) => [e.key, e.peerId, e.text]),
    ).toEqual([
      [0, "bbbb", "hello"],
      [1, "aaaa", "mine, echoed back"],
    ]);

    act(() => result.current.chat("  hello room  "));

    expect(socket.sent.at(-1)).toBe(
      JSON.stringify({ type: "chat", text: "hello room" }),
    );
  });

  it("the chat log survives a resume blip — reconnecting does not clear it", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => {
      join(socket);
      socket.receive(CHAT_SENT);
    });
    act(() => socket.close()); // network drop: the retry loop takes over

    expect(result.current.connection.phase).toBe("reconnecting");
    expect(result.current.chatLog.entries.map((e) => e.text)).toEqual([
      "hello",
    ]);
  });

  it("the chat log resets on a manual retry — a new session, a new log", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => {
      join(socket);
      socket.receive(CHAT_SENT);
    });
    act(() => socket.close());
    act(() => result.current.retry());

    expect(result.current.connection).toEqual({ phase: "connecting" });
    expect(result.current.chatLog).toEqual({ entries: [], isCropped: false });
  });

  it("the chat log resets when the room changes", () => {
    const { result, rerender } = renderHook(
      ({ roomId }: { roomId: string }) => useRoomSocket(roomId, FAKE_WEBSOCKET),
      { initialProps: { roomId: ROOM_ID } },
    );
    const socket = lastSocket();

    act(() => {
      join(socket);
      socket.receive(CHAT_SENT);
    });
    expect(result.current.chatLog.entries).toHaveLength(1);

    rerender({ roomId: "fedcba9876543210" });

    expect(result.current.chatLog).toEqual({ entries: [], isCropped: false });
  });

  it("tracks producers: welcome snapshot, live arrivals, closures, no duplicates", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => {
      socket.open();
      socket.receive({
        type: "welcome",
        protocolVersion: PROTOCOL_VERSION,
        you: { id: "aaaa", displayName: "quiet-falcon", isVisitor: true, connected: true },
        peers: [],
        producers: [{ peerId: "bbbb", shareId: "s1", producerId: "p1", kind: "video" }],
      });
    });
    expect(result.current.producers).toEqual([
      { peerId: "bbbb", shareId: "s1", producerId: "p1", kind: "video" },
    ]);

    act(() => {
      // The same share racing its own snapshot event stays single.
      socket.receive({
        type: "new-producer",
        peerId: "bbbb",
        shareId: "s1",
        producerId: "p1",
        kind: "video",
      });
      socket.receive({
        type: "new-producer",
        peerId: "bbbb",
        shareId: "s1",
        producerId: "p2",
        kind: "audio",
      });
    });
    expect(result.current.producers).toEqual([
      { peerId: "bbbb", shareId: "s1", producerId: "p1", kind: "video" },
      { peerId: "bbbb", shareId: "s1", producerId: "p2", kind: "audio" },
    ]);

    act(() => {
      socket.receive({ type: "producer-closed", producerId: "p1" });
    });
    expect(result.current.producers).toEqual([
      { peerId: "bbbb", shareId: "s1", producerId: "p2", kind: "audio" },
    ]);

    // consumer-closed is deliberately inert here (tiles key off
    // producer-closed) — assert it changes nothing.
    act(() => {
      socket.receive({ type: "consumer-closed", consumerId: "c1" });
    });
    expect(result.current.producers).toEqual([
      { peerId: "bbbb", shareId: "s1", producerId: "p2", kind: "audio" },
    ]);
  });

  it("ends with the server's code on error, and a later close does not overwrite it", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => {
      join(socket);
      socket.receive({ type: "error", code: "rate-limited" });
      socket.close();
    });

    expect(result.current.connection).toEqual({
      phase: "ended",
      reason: "rate-limited",
    });
  });

  it("a dropped socket freezes into reconnecting with a countdown (ROOM4)", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => {
      join(socket);
      socket.close(); // network drop mid-room
    });

    expect(result.current.connection).toEqual({
      phase: "reconnecting",
      joined: {
        you: "aaaa",
        yourName: "amber-otter",
        isSelfVisitor: true,
        peers: [
          { id: "bbbb", displayName: "bold-lynx", isVisitor: true, connected: true },
        ],
      },
    });
    // The deadline lands a rendering-millisecond shy of 60 whole
    // seconds — either shelf-edge is honest.
    expect(result.current.reconnect?.secondsLeft).toBeGreaterThanOrEqual(60);
    expect(result.current.reconnect?.secondsLeft).toBeLessThanOrEqual(61);
  });

  it("reconnects with nothing frozen when dropped mid-handshake", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => {
      socket.open();
      socket.close(); // network drop before the first welcome
    });

    expect(result.current.connection).toEqual({
      phase: "reconnecting",
      joined: null,
    });
    expect(result.current.reconnect?.secondsLeft).toBeGreaterThanOrEqual(60);
    expect(result.current.reconnect?.secondsLeft).toBeLessThanOrEqual(61);
  });

  it("marks peers disconnected/reconnected from the wire (ROOM3)", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => {
      join(socket);
      socket.receive({ type: "peer-disconnected", peerId: "bbbb" });
    });

    expect(result.current.connection).toMatchObject({
      peers: [
        { id: "bbbb", displayName: "bold-lynx", isVisitor: true, connected: false },
      ],
    });

    act(() => socket.receive({ type: "peer-reconnected", peerId: "bbbb" }));

    expect(result.current.connection).toMatchObject({
      peers: [{ id: "bbbb", connected: true }],
    });
  });

  it("gives up to reconnect-timeout once the budget burns down", () => {
    vi.useFakeTimers();

    try {
      const { result } = renderRoomHook();
      const socket = lastSocket();

      act(() => {
        join(socket);
        socket.close();
      });
      expect(result.current.connection.phase).toBe("reconnecting");

      // Burn the 60 s budget: each spawned retry dies unwelcomed, the
      // loop backs off, and the clock (mocked with the timers) runs.
      for (let i = 0; i < 12; i++) {
        act(() => {
          vi.advanceTimersByTime(10_000);
        });

        const attempt = FakeWebSocket.instances.at(-1)!;

        if (!attempt.isClosed) act(() => attempt.close());
      }

      expect(result.current.connection).toEqual({
        phase: "ended",
        reason: "reconnect-timeout",
      });
      expect(result.current.reconnect).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("retry() remounts the session for a manual second chance", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => {
      join(socket);
      socket.close();
    });
    expect(result.current.connection.phase).toBe("reconnecting");

    const before = FakeWebSocket.instances.length;
    act(() => result.current.retry());

    expect(FakeWebSocket.instances.length).toBe(before + 1);
    expect(result.current.connection).toEqual({ phase: "connecting" });
    expect(result.current.reconnect).toBeNull();
  });

  it("hangs up on unmount and ignores late frames afterwards", () => {
    const rendered = renderRoomHook();
    const socket = lastSocket();

    rendered.unmount();

    expect(socket.isClosed).toBe(true);

    act(() =>
      socket.receive({
        type: "peer-joined",
        peer: { id: "zzzz", displayName: "x", isVisitor: true, connected: true },
      }),
    );

    expect(rendered.result.current.connection).toEqual({
      phase: "connecting",
    });
  });

  it("an account joins under its authed name, not the guest identity", async () => {
    sessionState.user = { username: "admin", name: "Admin", role: "admin" };

    const rendered = renderRoomHook();

    // The token read is async (audit L3) — flush it, then the socket exists.
    await act(async () => {});

    const { result } = rendered;
    const socket = lastSocket();

    act(() => join(socket, "Admin"));

    expect(socket.sent[0]).toBe(
      JSON.stringify({
        type: "join",
        protocolVersion: PROTOCOL_VERSION,
        displayName: "Admin",
      }),
    );
    expect(result.current.connection).toMatchObject({ yourName: "Admin" });
  });

  it("waits for the session to resolve before opening the socket", async () => {
    // Pending: connecting an account under the unknown-yet name would
    // join it as the guest — the exact bug this gate exists for.
    sessionState.isPending = true;
    sessionState.user = { username: "admin", name: "Admin", role: "admin" };

    const rendered = renderRoomHook();

    expect(FakeWebSocket.instances.length).toBe(0);
    expect(rendered.result.current.connection).toEqual({
      phase: "connecting",
    });

    sessionState.isPending = false;
    act(() => rendered.rerender());
    await act(async () => {}); // flush the async token read

    const socket = lastSocket();

    expect(socket.url).toContain(ROOM_ID);
    expect(socket.sent).toEqual([]); // opened, not yet joined

    act(() => join(socket));

    expect(JSON.parse(socket.sent[0]!).displayName).toBe("Admin");
  });

  it("ignores session-refetch pending flips once resolved (visitor)", () => {
    // The bug this pins: better-auth refetches the session on tab
    // refocus, and a visitor's refetch flips isPending true mid-flight
    // (the data is null). That is fetch state, not identity — a live
    // room socket must not churn for it.
    const rendered = renderRoomHook();
    const socket = lastSocket();

    act(() => join(socket));
    expect(rendered.result.current.connection.phase).toBe("joined");

    sessionState.isPending = true;
    act(() => rendered.rerender());

    expect(socket.isClosed).toBe(false);
    expect(FakeWebSocket.instances).toHaveLength(1);

    sessionState.isPending = false;
    act(() => rendered.rerender());

    expect(socket.isClosed).toBe(false);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(rendered.result.current.connection.phase).toBe("joined");
  });

  it("rejoins under the stamped name when the identity changes mid-room", async () => {
    // The latch must gate fetch state only, never identity: an
    // account appearing mid-room (sign-in in another tab) reconnects
    // under the server-stamped name.
    const rendered = renderRoomHook();
    const visitorSocket = lastSocket();

    act(() => join(visitorSocket));
    expect(rendered.result.current.connection).toMatchObject({
      yourName: "amber-otter",
    });

    sessionState.user = { username: "admin", name: "Admin", role: "admin" };
    act(() => rendered.rerender());

    expect(visitorSocket.isClosed).toBe(true);

    await act(async () => {}); // flush the async token read
    expect(FakeWebSocket.instances).toHaveLength(2);

    const accountSocket = lastSocket();
    act(() => join(accountSocket, "Admin"));

    expect(JSON.parse(accountSocket.sent[0]!).displayName).toBe("Admin");
    expect(rendered.result.current.connection).toMatchObject({
      yourName: "Admin",
    });
  });
});

describe("pagehide (ROOM4b)", () => {
  it("leaves on a final page hide — beacon receipt, no grace ghost", () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    const rendered = renderRoomHook();
    const socket = lastSocket();
    act(() => join(socket));

    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });

    // The unload-safe goodbye: a keepalive beacon carrying the seat's
    // token (browsers don't guarantee ws close frames survive page
    // death), plus the best-effort 1000 close. (The session machinery
    // also fetches — only the /leave beacon counts.)
    const leaveCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith("/leave"),
    );

    expect(leaveCalls).toHaveLength(1);
    expect(leaveCalls[0]![1].keepalive).toBe(true);
    expect(JSON.parse(leaveCalls[0]![1].body)).toEqual({
      resumeToken: "seat-token-1",
    });
    expect(socket.isClosed).toBe(true);

    // Deliberate, not dead: no reconnecting transition, and the loop
    // schedules no retry — the page is going away and knows it.
    expect(rendered.result.current.connection.phase).toBe("joined");
    expect(FakeWebSocket.instances).toHaveLength(1);

    vi.unstubAllGlobals();
  });

  it("keeps the session alive through a bfcache put", () => {
    renderRoomHook();
    const socket = lastSocket();
    act(() => join(socket));

    act(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pagehide", { persisted: true }),
      );
    });

    expect(socket.isClosed).toBe(false);
  });
});
