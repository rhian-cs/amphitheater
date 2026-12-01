import { useState } from "react";
import type { PeerId } from "@amphi/shared/protocol";
import { currentYou, type ChatEntry, type ChatLog } from "../../roomState";
import type { RoomSession } from "../../useRoomSocket";
import { useViewportWidth } from "../../useViewportWidth";
import { clampDockWidth, DEFAULT_DOCK_WIDTH, maxDockWidth } from "./chatDockWidth";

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
  /** The dock's width in px: what the reader asked for, clamped to
   * the viewport (CHAT6). The sheet ignores it. */
  dockWidth: number;
  /** The ceiling `dockWidth` is clamped to at this viewport — the
   * splitter's `aria-valuemax`. */
  dockMaxWidth: number;
  /** Widens or narrows the dock — clamped; in memory, like `isOpen`. */
  resizeDock: (width: number) => void;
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
 * Unseen is DERIVED from the log, never counted in an effect: the
 * entries after the one latched when the panel last closed — by
 * identity, not key (keys are only unique within one log, and a
 * reset replays them). Open means seen — even in a background tab —
 * so closing latches the newest entry at that moment; messages that
 * arrived while open never count. A latched entry that has since
 * been cropped away means everything left is newer — all unseen.
 */
export function useRoomChat(
  session: Pick<RoomSession, "chatLog" | "chat" | "connection">,
): RoomChat {
  const { chatLog, chat, connection } = session;
  const { entries } = chatLog;
  const [isOpen, setOpen] = useState(false);
  /**
   * The newest entry at the moment the panel last closed. Entries are
   * immutable and the fold never rewrites one, so this object is the
   * reader's bookmark for as long as it stays in the log; a reset
   * mints new objects even for a replayed key, so the first message
   * of a fresh log never reads as the one just seen (CHAT5 — keyed
   * from 0, it was indistinguishable from an empty log, and the first
   * message of a session never badged).
   */
  const [seen, setSeen] = useState<ChatEntry | null>(null);

  // The dock's width: what the reader asked for (clamped when they
  // asked, against the viewport then), clamped again in render against
  // the viewport now — so a window shrink narrows the dock instead of
  // overflowing, and growing back restores the ask.
  const [requestedDockWidth, setRequestedDockWidth] = useState(DEFAULT_DOCK_WIDTH);
  const viewportWidth = useViewportWidth();

  const seenIndex = seen === null ? -1 : entries.lastIndexOf(seen);
  const unseenCount = isOpen ? 0 : entries.length - (seenIndex + 1);

  const close = () => {
    setSeen(entries.at(-1) ?? null);
    setOpen(false);
  };

  return {
    log: chatLog,
    you: currentYou(connection),
    isOpen,
    unseenCount,
    dockWidth: clampDockWidth(requestedDockWidth, viewportWidth),
    dockMaxWidth: maxDockWidth(viewportWidth),
    resizeDock: (width: number) =>
      setRequestedDockWidth(clampDockWidth(width, viewportWidth)),
    toggle: () => (isOpen ? close() : setOpen(true)),
    close,
    send: chat,
  };
}
