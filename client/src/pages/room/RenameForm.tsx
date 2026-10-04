import { useTranslation } from "react-i18next";
import { isValidDisplayName } from "@amphi/shared/names";
import { useState, type FormEvent } from "react";

/** Adopts a new display name; trimmed, shared-rule validated, confirmed
 * by the server's echo rather than optimistic local state. */
export function RenameForm({
  currentName,
  onRename,
}: {
  currentName: string;
  onRename: (displayName: string) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(currentName);

  // Controlled by draft: after a rename the server confirms what draft
  // already holds, so no re-seeding is needed.
  const trimmed = draft.trim();
  const canSubmit = isValidDisplayName(trimmed);

  const submit = (event: FormEvent) => {
    event.preventDefault();

    if (!canSubmit) return;

    onRename(trimmed);
  };

  return (
    <form onSubmit={submit} className="mt-6 flex items-center justify-center gap-2">
      <label className="sr-only" htmlFor="rename-input">
        {t("room.live.displayName")}
      </label>
      <input
        id="rename-input"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        maxLength={32}
        autoComplete="off"
        className="w-56 rounded-md border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-sm text-neutral-200 focus:border-amber-400 focus:outline-none"
        placeholder={t("room.live.displayName")}
      />
      <button
        type="submit"
        disabled={!canSubmit}
        className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 enabled:hover:border-amber-400 disabled:opacity-40"
      >
        {t("room.live.rename")}
      </button>
    </form>
  );
}
