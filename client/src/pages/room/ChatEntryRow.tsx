import { memo } from "react";
import { useTranslation } from "react-i18next";
import type { PeerId } from "@amphi/shared/protocol";
import type { ChatEntry } from "../../roomState";
import { formatChatTime } from "./chatTime";
import { VisitorTag } from "./VisitorTag";

/**
 * One chat line (task 13): the author's name with the roster's tags —
 * `(visitor)` when the server says so, `(you)` on own lines — the time
 * right-aligned, the text below with its line breaks. Plain text only:
 * React escapes it, nothing is markup and nothing is linkified.
 *
 * Memoized: an entry object keeps its identity across appends (the log
 * only ever adds and crops), `now` moves at midnight and `locale` with
 * the UI language, so a new message re-renders exactly one row — the
 * new one — instead of the whole retained log (CHAT4's measurement).
 */
export const ChatEntryRow = memo(function ChatEntryRow({
  entry,
  you,
  now,
  locale,
}: {
  entry: ChatEntry;
  you: PeerId | undefined;
  now: number;
  locale: string;
}) {
  const { t } = useTranslation();
  const isYou = entry.peerId === you;

  return (
    <li className="flex flex-col gap-0.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-sm font-medium text-neutral-200">
          {entry.displayName}
          {entry.isVisitor && (
            <>
              {" "}
              <VisitorTag />
            </>
          )}
          {isYou && <span className="font-normal text-neutral-500"> {t("room.live.you")}</span>}
        </span>
        <time
          dateTime={new Date(entry.sentAt).toISOString()}
          className="shrink-0 text-xs tabular-nums text-neutral-500"
        >
          {formatChatTime(entry.sentAt, now, locale)}
        </time>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm text-neutral-300">{entry.text}</p>
    </li>
  );
});
