import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { ChatPanel } from "./ChatPanel";
import { DOCK_KEYBOARD_STEP, DOCK_MIN_WIDTH } from "./chatDockWidth";
import type { RoomChat } from "./useRoomChat";

/**
 * The desktop shell (task 13, `sm` and up): a column docked beside the
 * stage, shrinking it — Google Meet's in-call chat (§7 Q3). No X of
 * its own: the header's button closes it, and so does Escape (§7 Q11);
 * an outside click never does. Its body is the same ChatPanel the
 * phone sheet shows. Mounted only while open; the state is the
 * owner's.
 *
 * Resizable by its inner edge (CHAT6): a window splitter — the
 * ARIA pattern, focusable, ArrowLeft widens and ArrowRight narrows —
 * and a pointer drag on pointer capture, so the pointer may wander
 * off the strip mid-drag. Left widens, right narrows, as pulling the
 * edge would. The width is the owner's: a close/reopen or a reconnect
 * blip's remount keeps it.
 */
export function ChatDock({ chat }: { chat: RoomChat }) {
  const { t } = useTranslation();
  const { close, dockWidth, dockMaxWidth, resizeDock } = chat;
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("keydown", onKeyDown);

    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close]);

  // While a drag runs the whole page wears the resize cursor and
  // loses text selection — a sweep across the stage would otherwise
  // select it. Effect, not handler, so an unmount mid-drag restores it.
  useEffect(() => {
    if (!isDragging) return;

    const { style } = document.body;
    const previousCursor = style.cursor;
    const previousSelect = style.userSelect;
    style.cursor = "col-resize";
    style.userSelect = "none";

    return () => {
      style.cursor = previousCursor;
      style.userSelect = previousSelect;
    };
  }, [isDragging]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // No focus steal and no selection on the press; keyboards Tab here.
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { x: event.clientX, width: dockWidth };
    setIsDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = drag.current;

    if (start) resizeDock(start.width + (start.x - event.clientX));
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;

    drag.current = null;
    setIsDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  const onSplitterKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

    event.preventDefault();
    const step = event.key === "ArrowLeft" ? DOCK_KEYBOARD_STEP : -DOCK_KEYBOARD_STEP;
    resizeDock(dockWidth + step);
  };

  return (
    <aside
      aria-label={t("room.live.chat.title")}
      className="relative ml-4 w-80 max-w-full shrink-0"
      style={{ width: dockWidth }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("room.live.chat.resize")}
        aria-valuemin={DOCK_MIN_WIDTH}
        aria-valuemax={dockMaxWidth}
        aria-valuenow={dockWidth}
        tabIndex={0}
        data-dragging={isDragging || undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onKeyDown={onSplitterKeyDown}
        className="group absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize touch-none outline-none focus-visible:outline-2 focus-visible:outline-primary"
      >
        {/* The grip: a hairline that lights up on hover, focus, and drag. */}
        <span
          aria-hidden
          className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-transparent transition group-hover:bg-primary/50 group-focus-visible:bg-primary/50 group-data-dragging:bg-primary"
        />
      </div>

      <div className="flex h-full min-w-0 flex-col overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900">
        <header className="border-b border-neutral-800 px-3 py-2 text-sm font-medium text-neutral-200">
          {t("room.live.chat.title")}
        </header>
        <ChatPanel log={chat.log} you={chat.you} onSend={chat.send} />
      </div>
    </aside>
  );
}
