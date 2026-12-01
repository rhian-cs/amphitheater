import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { ChatPanel } from "./ChatPanel";
import type { RoomChat } from "./useRoomChat";

/**
 * The desktop shell (task 13, `sm` and up): a column docked beside the
 * stage, shrinking it — Google Meet's in-call chat (§7 Q3). No X of
 * its own: the header's button closes it, and so does Escape (§7 Q11);
 * an outside click never does. Its body is the same ChatPanel the
 * phone sheet shows. Mounted only while open; the state is the
 * owner's.
 */
export function ChatDock({ chat }: { chat: RoomChat }) {
  const { t } = useTranslation();
  const { close } = chat;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("keydown", onKeyDown);

    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close]);

  return (
    <aside
      aria-label={t("room.live.chat.title")}
      className="ml-4 flex w-80 max-w-[45vw] shrink-0 flex-col overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900"
    >
      <header className="border-b border-neutral-800 px-3 py-2 text-sm font-medium text-neutral-200">
        {t("room.live.chat.title")}
      </header>
      <ChatPanel log={chat.log} you={chat.you} onSend={chat.send} />
    </aside>
  );
}
