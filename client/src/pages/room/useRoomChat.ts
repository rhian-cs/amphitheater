import { useState } from "react";
import type { PeerId } from "@amphi/shared/protocol";
import { currentYou, type ChatLog } from "../../roomState";
import type { RoomSession } from "../../useRoomSocket";

/**
 * What the chat UI needs from its owner (RoomLive) — one object, so it
 * rides the props the way `audio` and `layer` already do.
 */
export type RoomChat = {
  log: ChatLog;
  /** The reader's own peer id while they hold a seat — the `(you)` tag. */
  you: PeerId | undefined;
  isOpen: boolean;
  /** Arrivals since the panel was last open — 0 while it is open. */
  unseenCount: number;
  toggle: () => void;
  close: () => void;
  /** The session's send: normalized and checked before the wire
   * (CHAT2), a no-op unless joined. */
  send: (text: string) => void;
};

/**
 * The chat's UI state (task 13), at the RoomLive level so it outlives
 * the `JoinedRoom` remount on every reconnect blip. "Open" is in
 * memory only — a reload starts closed — and lives exactly as long as
 * the tab does (§7 Q11).
 *
 * Unseen is DERIVED from the log's keys, never counted in an effect:
 * the newest key minus the key the reader had seen when the panel last
 * closed. Open means seen — even in a background tab — so closing
 * latches the newest key at that moment; messages that arrived while
 * open never count. Keys restart when the session resets the log, and
 * a seen key newer than the log's newest would swallow the fresh
 * count — hence the reset to zero in that case.
 */
export function useRoomChat(
  session: Pick<RoomSession, "chatLog" | "chat" | "connection">,
): RoomChat {
  const { chatLog, chat, connection } = session;
  const [isOpen, setOpen] = useState(false);
  const [seenKey, setSeenKey] = useState(0);

  const lastKey = chatLog.entries.at(-1)?.key ?? 0;
  const seenFrom = lastKey < seenKey ? 0 : seenKey;

  const close = () => {
    setSeenKey(lastKey);
    setOpen(false);
  };

  return {
    log: chatLog,
    you: currentYou(connection),
    isOpen,
    unseenCount: isOpen ? 0 : lastKey - seenFrom,
    toggle: () => (isOpen ? close() : setOpen(true)),
    close,
    send: chat,
  };
}
