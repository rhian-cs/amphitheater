// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { PROTOCOL_VERSION } from "@amphi/shared";
import { afterEach, describe, expect, it } from "vitest";
import { FAKE_WEBSOCKET, FakeWebSocket } from "./testing/fakeWebSocket";
import { useRoomSocket } from "./useRoomSocket";

const ROOM_ID = "0123456789abcdef";

afterEach(() => {
  FakeWebSocket.instances.length = 0;
});

function renderRoomHook(): { current: ReturnType<typeof useRoomSocket> } {
  const rendered = renderHook(() => useRoomSocket(ROOM_ID, FAKE_WEBSOCKET));

  return rendered.result;
}

describe("useRoomSocket", () => {
  it("walks connecting → joined on welcome, tracking peers", () => {
    const result = renderRoomHook();

    expect(result.current).toEqual({ phase: "connecting" });

    const socket = FakeWebSocket.instances.at(-1);

    if (!socket) throw new Error("no socket was created");

    act(() => {
      socket.open();
      socket.receive({
        type: "welcome",
        protocolVersion: PROTOCOL_VERSION,
        you: "aaaa",
        peers: [{ id: "bbbb" }],
      });
    });

    expect(result.current).toEqual({
      phase: "joined",
      you: "aaaa",
      peers: [{ id: "bbbb" }],
    });

    act(() => socket.receive({ type: "peer-joined", peer: { id: "cccc" } }));

    expect(result.current).toEqual({
      phase: "joined",
      you: "aaaa",
      peers: [{ id: "bbbb" }, { id: "cccc" }],
    });

    act(() => socket.receive({ type: "peer-left", peerId: "bbbb" }));

    expect(result.current).toEqual({
      phase: "joined",
      you: "aaaa",
      peers: [{ id: "cccc" }],
    });
  });

  it("ends with the server's code on error, and a later close does not overwrite it", () => {
    const result = renderRoomHook();
    const socket = FakeWebSocket.instances.at(-1);

    if (!socket) throw new Error("no socket was created");

    act(() => {
      socket.open();
      socket.receive({
        type: "welcome",
        protocolVersion: PROTOCOL_VERSION,
        you: "aaaa",
        peers: [],
      });
      socket.receive({ type: "error", code: "room-full" });
      socket.close();
    });

    expect(result.current).toEqual({ phase: "ended", reason: "room-full" });
  });

  it("ends with connection-lost when the socket closes without a server error", () => {
    const result = renderRoomHook();
    const socket = FakeWebSocket.instances.at(-1);

    if (!socket) throw new Error("no socket was created");

    act(() => {
      socket.open();
      socket.close(); // e.g. network drop mid-handshake
    });

    expect(result.current).toEqual({
      phase: "ended",
      reason: "connection-lost",
    });
  });

  it("hangs up on unmount and ignores late frames afterwards", () => {
    const rendered = renderHook(() => useRoomSocket(ROOM_ID, FAKE_WEBSOCKET));
    const socket = FakeWebSocket.instances.at(-1);

    if (!socket) throw new Error("no socket was created");

    rendered.unmount();

    expect(socket.isClosed).toBe(true);

    act(() => socket.receive({ type: "peer-joined", peer: { id: "zzzz" } }));

    expect(rendered.result.current).toEqual({ phase: "connecting" });
  });
});
