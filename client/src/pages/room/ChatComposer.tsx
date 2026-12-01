import { useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { MAX_CHAT_LENGTH } from "@amphi/shared/protocol";

/**
 * The chat draft (task 13): a one-row textarea and a Send button. Enter
 * sends at once; Shift+Enter is the browser's own newline; Enter during
 * an IME composition confirms the composition instead. The draft is
 * capped at the wire's limit (UTF-16 units, the same unit the textarea
 * and `isValidChatText` count). Sending hands the raw draft to `onSend`
 * — normalization is the socket's job, right before the wire.
 */
export function ChatComposer({ onSend }: { onSend: (text: string) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const canSend = draft.trim().length > 0;

  const submit = () => {
    if (!canSend) return;

    onSend(draft);
    setDraft("");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey) return;

    // Safari fires compositionend before this keydown, so isComposing is
    // already false there; 229 is the composition Enter's keyCode.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;

    event.preventDefault();
    submit();
  };

  return (
    <div className="flex items-end gap-2 border-t border-neutral-800 p-2">
      <textarea
        rows={1}
        value={draft}
        maxLength={MAX_CHAT_LENGTH}
        aria-label={t("room.live.chat.placeholder")}
        placeholder={t("room.live.chat.placeholder")}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={onKeyDown}
        className="min-w-0 flex-1 resize-none rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-primary focus:outline-none"
      />
      <button
        type="button"
        disabled={!canSend}
        onClick={submit}
        className="flex h-9 items-center rounded-lg bg-primary px-3 text-sm font-medium leading-4 text-neutral-950 transition hover:bg-primary-strong disabled:pointer-events-none disabled:opacity-40"
      >
        {t("room.live.chat.send")}
      </button>
    </div>
  );
}
