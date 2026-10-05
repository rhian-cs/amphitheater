import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  createAdminAccount,
  UsernameTakenError,
} from "../../api";
import type { CreateAccountResponse } from "@amphi/shared/admin";

/**
 * After first run, this is the only door in: admins mint accounts and
 * hand over credentials once.
 */
export function CreateAccountForm({
  onCreated,
  className = "",
}: {
  onCreated: (created: CreateAccountResponse) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"taken" | "unexpected" | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();

    if (busy) {
      return;
    }

    setBusy(true);
    setError(null);

    try {
      const created = await createAdminAccount(username.trim());
      onCreated(created);
      setUsername("");
    } catch (err) {
      setError(err instanceof UsernameTakenError ? "taken" : "unexpected");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={className}>
      <h2 className="text-lg font-semibold">{t("admin.createTitle")}</h2>

      <div className="mt-2 flex items-end gap-3">
        <label className="text-sm text-neutral-300">
          {t("admin.createUsername")}
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
            minLength={3}
            maxLength={30}
            className="mt-1 block rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-neutral-100"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-neutral-950 transition hover:bg-primary-strong disabled:opacity-50"
        >
          {busy ? t("admin.working") : t("admin.createAccount")}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {t(
            error === "taken"
              ? "admin.errors.taken"
              : "admin.errors.unexpected",
          )}
        </p>
      )}
    </form>
  );
}
