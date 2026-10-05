import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CreateAccountResponse } from "@amphi/shared/admin";

/** The once-only hand-off: credentials the admin copies right now. */
export function OneTimePasswordCard({
  handOff,
  onDismiss,
  className = "",
}: {
  handOff: CreateAccountResponse;
  onDismiss: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const [hasCopied, setHasCopied] = useState(false);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(
        `${t("admin.oneTime.username")}: ${handOff.username}\n${t(
          "admin.oneTime.password",
        )}: ${handOff.oneTimePassword}`,
      );
      setHasCopied(true);
    } catch {
      // Clipboard may be unavailable (permissions, http); the text
      // stays selectable as the fallback.
    }
  }

  return (
    <section
      aria-label={t("admin.oneTime.title")}
      className={`rounded-lg border border-primary-soft/40 bg-primary-soft/10 p-4 ${className}`}
    >
      <h2 className="text-lg font-semibold">{t("admin.oneTime.title")}</h2>
      <p className="mt-1 text-sm text-neutral-300">
        {t("admin.oneTime.body")}
      </p>

      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex gap-2">
          <dt className="text-neutral-500">{t("admin.oneTime.username")}</dt>
          <dd className="font-mono">{handOff.username}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-neutral-500">{t("admin.oneTime.password")}</dt>
          <dd className="select-all font-mono">{handOff.oneTimePassword}</dd>
        </div>
      </dl>

      <div className="mt-3 flex gap-3 text-sm">
        <button
          type="button"
          onClick={() => void onCopy()}
          className="text-primary-strong underline"
        >
          {hasCopied ? t("admin.oneTime.copied") : t("admin.oneTime.copy")}
        </button>
        <button type="button" onClick={onDismiss} className="text-neutral-400 underline">
          {t("admin.oneTime.done")}
        </button>
      </div>
    </section>
  );
}
