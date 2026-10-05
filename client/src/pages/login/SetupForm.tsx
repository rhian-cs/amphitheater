import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AuthActions } from "../../authActions";
import { AuthFields } from "./AuthFields";
import { useAuthSubmit } from "./useAuthSubmit";

/** First-run form: creates the administrator account. */
export function SetupForm({
  actions,
  className = "",
}: {
  actions: AuthActions;
  className?: string;
}) {
  const { t } = useTranslation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");

  const { busy, errorText, onSubmit } = useAuthSubmit(() =>
    actions.setupAccount({
      username: username.trim(),
      password,
      name: name.trim() || undefined,
    }),
  );

  return (
    <form onSubmit={onSubmit} className={className}>
      <AuthFields
        username={username}
        password={password}
        passwordAutoComplete="new-password"
        onUsernameChange={setUsername}
        onPasswordChange={setPassword}
      />
      <label className="mt-4 block text-left text-sm text-neutral-300">
        {t("login.name")}
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-neutral-100"
        />
      </label>

      <button
        type="submit"
        disabled={busy}
        className="mt-6 w-full rounded-full bg-primary px-6 py-2.5 font-medium text-neutral-950 transition hover:bg-primary-strong disabled:opacity-50"
      >
        {busy ? t("login.working") : t("login.createAdmin")}
      </button>

      {errorText && (
        <p role="alert" className="mt-4 text-sm text-red-400">
          {errorText}
        </p>
      )}
    </form>
  );
}
