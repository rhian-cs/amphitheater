// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChatEntry, ChatLog } from "../../roomState";
import { applyChatMessage, emptyChatLog } from "../../roomState";
import type { RoomSession } from "../../useRoomSocket";
import { useRoomChat, type RoomChat } from "./useRoomChat";

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const SEND = vi.fn();

/** A log whose entries are keyed 0..n-1 — the fold's numbering. The
 * same key is the same object across calls, the way the real fold
 * keeps an entry's identity when it appends; `freshLog` is a reset. */
const LEDGER = new Map<number, ChatEntry>();

function entry(key: number): ChatEntry {
  let built = LEDGER.get(key);

  if (!built) {
    built = {
      type: "chat-sent",
      peerId: "bbbb",
      displayName: "bold-lynx",
      isVisitor: true,
      text: `message ${key}`,
      sentAt: key,
      key,
    };
    LEDGER.set(key, built);
  }

  return built;
}

function log(...keys: number[]): ChatLog {
  return { entries: keys.map(entry), isCropped: false };
}

/** A reset log: new objects even for a replayed key — what a fresh
 * `applyChatMessage` chain mints after a room change or a retry. */
function freshLog(...keys: number[]): ChatLog {
  return { entries: keys.map((key) => ({ ...entry(key) })), isCropped: false };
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

    // Room change or manual retry: a fresh log, keys from 0 again —
    // new objects, so identity tells the fresh one from the read one.
    hook.rerender({ current: freshLog(1) });

    expect(hook.result.current.unseenCount).toBe(1);
  });

  it("a latched entry that has since been cropped away: everything left is newer, all unseen", () => {
    const hook = renderChat(log(1, 2, 3, 4, 5));

    toggle(hook);
    close(hook);

    // The cap took entry 5 while the panel was shut; 6, 7, 8 are all
    // newer than anything the reader saw.
    hook.rerender({ current: log(6, 7, 8) });

    expect(hook.result.current.unseenCount).toBe(3);
  });

  // The regression this hook shipped with (CHAT5 e2e): the fixtures
  // above are keyed by hand, but the real fold numbered its first
  // entry 0 — and the hook once read keys, where 0 meant "nothing
  // seen", so a lone first message never badged. Identity cannot
  // collide; this is built through the real fold, not `log()`.
  it("counts the FIRST message of a log the real fold builds, fresh and after a reset", () => {
    const message = (text: string) => ({
      type: "chat-sent" as const,
      peerId: "bbbb" as const,
      displayName: "bold-lynx",
      isVisitor: true,
      text,
      sentAt: 1_000,
    });
    const hook = renderChat(emptyChatLog());

    expect(hook.result.current.unseenCount).toBe(0);
    hook.rerender({ current: applyChatMessage(emptyChatLog(), message("the first ever")) });
    expect(hook.result.current.unseenCount).toBe(1);

    // Seen and closed, then the session resets the log: the first
    // fresh message counts too — not swallowed by the older seen key.
    toggle(hook);
    close(hook);
    hook.rerender({ current: applyChatMessage(emptyChatLog(), message("the first after a reset")) });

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
