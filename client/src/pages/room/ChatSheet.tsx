import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { ChatPanel } from "./ChatPanel";
import type { RoomChat } from "./useRoomChat";

/**
 * The phone shell (task 13, below `sm`): a native <dialog> on the
 * ShareDialog pattern — showModal() brings the focus trap, Escape
 * (the "cancel" event) and the backdrop; a click on the backdrop and
 * the X close too. ~90% of the screen; its body is the same ChatPanel
 * the dock shows. Mounted only while open, so it always opens itself
 * on mount; the state is the owner's and outlives it.
 */
export function ChatSheet({ chat }: { chat: RoomChat }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // StrictMode remounts effects in dev; showModal on an already-open
    // dialog throws, so guard on `open`.
    const dialog = ref.current;

    if (dialog && !dialog.open) dialog.showModal();
  });

  return (
    <dialog
      ref={ref}
      aria-label={t("room.live.chat.title")}
      // Escape arrives as "cancel": swallow the native close so every
      // dismissal funnels through the owner's state.
      onCancel={(event) => {
        event.preventDefault();
        chat.close();
      }}
      // A click on the backdrop lands on the dialog ELEMENT itself (the
      // ::backdrop pseudo never receives events): target === currentTarget
      // means "outside the sheet" — close. Content clicks carry deeper
      // targets (the panel fills the dialog, `p-0`, so no padding zone
      // masquerades as backdrop).
      onClick={(event) => {
        if (event.target === event.currentTarget) chat.close();
      }}
      className="m-auto h-[90dvh] w-[90vw] rounded-lg border border-neutral-800 bg-neutral-900 p-0 text-left backdrop:bg-black/60"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between border-b border-neutral-800 px-3 py-2">
          <h2 className="text-sm font-medium text-neutral-200">
            {t("room.live.chat.title")}
          </h2>
          <button
            type="button"
            onClick={chat.close}
            aria-label={t("room.live.chat.close")}
            className="rounded p-1 text-neutral-500 transition hover:bg-neutral-800 hover:text-neutral-200"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>
        <ChatPanel log={chat.log} you={chat.you} onSend={chat.send} />
      </div>
    </dialog>
  );
}
