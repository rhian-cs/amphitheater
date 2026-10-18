// @vitest-environment jsdom
import { act, renderHook, type RenderHookResult } from "@testing-library/react";
import { PROTOCOL_VERSION } from "@amphi/shared/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetDisplayName } from "./displayName";
import { FAKE_WEBSOCKET, FakeWebSocket } from "./testing/fakeWebSocket";
import { useRoomSocket, type RoomSession } from "./useRoomSocket";

const ROOM_ID = "0123456789abcdef";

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

afterEach(() => {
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
        producers: [{ peerId: "bbbb", producerId: "p1", kind: "video" }],
      });
    });
    expect(result.current.producers).toEqual([
      { peerId: "bbbb", producerId: "p1", kind: "video" },
    ]);

    act(() => {
      // The same share racing its own snapshot event stays single.
      socket.receive({
        type: "new-producer",
        peerId: "bbbb",
        producerId: "p1",
        kind: "video",
      });
      socket.receive({
        type: "new-producer",
        peerId: "bbbb",
        producerId: "p2",
        kind: "audio",
      });
    });
    expect(result.current.producers).toEqual([
      { peerId: "bbbb", producerId: "p1", kind: "video" },
      { peerId: "bbbb", producerId: "p2", kind: "audio" },
    ]);

    act(() => {
      socket.receive({ type: "producer-closed", producerId: "p1" });
    });
    expect(result.current.producers).toEqual([
      { peerId: "bbbb", producerId: "p2", kind: "audio" },
    ]);

    // consumer-closed is deliberately inert here (tiles key off
    // producer-closed) — assert it changes nothing.
    act(() => {
      socket.receive({ type: "consumer-closed", consumerId: "c1" });
    });
    expect(result.current.producers).toEqual([
      { peerId: "bbbb", producerId: "p2", kind: "audio" },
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

  it("ends with connection-lost when the socket closes without a server error", () => {
    const { result } = renderRoomHook();
    const socket = lastSocket();

    act(() => {
      socket.open();
      socket.close(); // e.g. network drop mid-handshake
    });

    expect(result.current.connection).toEqual({
      phase: "ended",
      reason: "connection-lost",
    });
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
