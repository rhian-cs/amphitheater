// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatLog } from "../../roomState";
import type { RoomSession } from "../../useRoomSocket";
import { useRoomChat, type RoomChat } from "./useRoomChat";

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const SEND = vi.fn();

/** A log whose entries are keyed 1..n — the key is all the hook reads. */
function log(...keys: number[]): ChatLog {
  return {
    entries: keys.map((key) => ({
      type: "chat-sent" as const,
      peerId: "bbbb" as const,
      displayName: "bold-lynx",
      isVisitor: true,
      text: `message ${key}`,
      sentAt: key,
      key,
    })),
    isCropped: false,
  };
}

function sessionFor(
  chatLog: ChatLog,
): Pick<RoomSession, "chatLog" | "chat" | "connection"> {
  return {
    chatLog,
    chat: SEND,
    connection: {
      phase: "joined",
      you: "aaaa",
      yourName: "amber-otter",
      isSelfVisitor: true,
      peers: [],
    },
  };
}

function renderChat(initial: ChatLog) {
  return renderHook(
    ({ current }: { current: ChatLog }) => useRoomChat(sessionFor(current)),
    { initialProps: { current: initial } },
  );
}

type Handle = { result: { current: RoomChat } };

const toggle = ({ result }: Handle) => act(() => result.current.toggle());
const close = ({ result }: Handle) => act(() => result.current.close());

describe("useRoomChat (task 13)", () => {
  it("starts closed with nothing unseen, seated as `you`, sending through the session", () => {
    const { result } = renderChat(log());

    expect(result.current.isOpen).toBe(false);
    expect(result.current.unseenCount).toBe(0);
    expect(result.current.you).toBe("aaaa");
    expect(result.current.send).toBe(SEND);
    expect(result.current.log).toEqual(log());
  });

  it("counts arrivals only while closed", () => {
    const hook = renderChat(log());

    expect(hook.result.current.unseenCount).toBe(0);

    hook.rerender({ current: log(1, 2, 3) });

    expect(hook.result.current.unseenCount).toBe(3);

    // Nothing new, nothing new to count.
    hook.rerender({ current: log(1, 2, 3) });

    expect(hook.result.current.unseenCount).toBe(3);
  });

  it("a message already in the log when the panel is closed counts as unseen", () => {
    const { result } = renderChat(log(1, 2));

    expect(result.current.unseenCount).toBe(2);
  });

  it("opening clears the count; arrivals while open are seen — the panel need not be in focus", () => {
    const hook = renderChat(log(1, 2));

    expect(hook.result.current.unseenCount).toBe(2);

    toggle(hook);
    expect(hook.result.current.isOpen).toBe(true);
    expect(hook.result.current.unseenCount).toBe(0);

    hook.rerender({ current: log(1, 2, 3, 4) });

    expect(hook.result.current.unseenCount).toBe(0);

    close(hook);

    expect(hook.result.current.isOpen).toBe(false);
    expect(hook.result.current.unseenCount).toBe(0);
  });

  it("after closing, counting resumes from where the panel closed", () => {
    const hook = renderChat(log(1, 2));

    toggle(hook);
    hook.rerender({ current: log(1, 2, 3) });
    close(hook);

    expect(hook.result.current.unseenCount).toBe(0);

    hook.rerender({ current: log(1, 2, 3, 4, 5) });

    expect(hook.result.current.unseenCount).toBe(2);
  });

  it("a log reset by the session is not swallowed by an older seen key", () => {
    const hook = renderChat(log(1, 2, 3, 4, 5));

    toggle(hook);
    close(hook);

    // Room change or manual retry: a fresh log, keys from 1 again.
    hook.rerender({ current: log(1) });

    expect(hook.result.current.unseenCount).toBe(1);
  });

  it("toggle closes an open panel", () => {
    const hook = renderChat(log(1));

    toggle(hook);
    toggle(hook);

    expect(hook.result.current.isOpen).toBe(false);
    expect(hook.result.current.unseenCount).toBe(0);
  });
});
