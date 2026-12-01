import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { History } from "lucide-react";
import type { PeerId } from "@amphi/shared/protocol";
import { MAX_CHAT_ENTRIES, type ChatLog } from "../../roomState";
import { ChatComposer } from "./ChatComposer";
import { ChatEntryRow } from "./ChatEntryRow";

/** A reader this close to the bottom is following it; new messages keep them there. */
const STICK_DISTANCE_PX = 40;

/**
 * "Now" for day comparisons: midnight of the current local day, so the
 * snapshot is stable for the whole day and the store never thrashes. A
 * render after midnight picks up the new day by itself, with the next
 * message — there is no timer. (Reading the clock in render would be
 * impure; this is React's sanctioned way to read changing external
 * state.)
 */
function getToday(): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return today.getTime();
}

const subscribeToNothing = () => () => {};

function useToday(): number {
  return useSyncExternalStore(subscribeToNothing, getToday);
}

/**
 * The chat body shared by both shells (task 13): a live region that
 * sticks to the bottom while the reader is at the bottom and never
 * yanks down a reader who scrolled up, the cropped marker as the list's
 * first row once older messages were dropped, and the composer. Pure
 * rendering of a `ChatLog` — who owns the log and what "seen" means
 * live in `useRoomChat` (CHAT4). `now` is only for tests — production
 * reads the day from the clock hook.
 */
export function ChatPanel({
  log,
  you,
  onSend,
  now,
  locale,
}: {
  log: ChatLog;
  you: PeerId | undefined;
  onSend: (text: string) => void;
  now?: number;
  locale?: string;
}) {
  const { t, i18n } = useTranslation();
  const language = locale ?? i18n.language;
  const today = useToday();
  const currentTime = now ?? today;
  const listRef = useRef<HTMLUListElement>(null);
  const isFollowing = useRef(true);
  const count = log.entries.length;

  // In layout, so the scroll lands before paint — no flicker on append.
  useLayoutEffect(() => {
    const list = listRef.current;

    if (list && isFollowing.current) list.scrollTop = list.scrollHeight;
  }, [count]);

  const onScroll = () => {
    const list = listRef.current;

    if (list) {
      isFollowing.current = list.scrollHeight - list.scrollTop - list.clientHeight <= STICK_DISTANCE_PX;
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {count === 0 ? (
        <p className="flex flex-1 items-center justify-center px-3 text-center text-sm text-neutral-500">
          {t("room.live.chat.empty")}
        </p>
      ) : (
        <ul
          ref={listRef}
          onScroll={onScroll}
          role="log"
          aria-live="polite"
          aria-label={t("room.live.chat.title")}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-2"
        >
          {log.isCropped && (
            <li className="flex items-center justify-center gap-1.5 text-xs text-neutral-500">
              <History className="size-3.5" aria-hidden />
              {t("room.live.chat.cropped", { count: MAX_CHAT_ENTRIES.toLocaleString(language) })}
            </li>
          )}
          {log.entries.map((entry) => (
            <ChatEntryRow key={entry.key} entry={entry} you={you} now={currentTime} locale={language} />
          ))}
        </ul>
      )}
      <ChatComposer onSend={onSend} />
    </div>
  );
}
