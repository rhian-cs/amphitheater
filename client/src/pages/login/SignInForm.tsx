import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AuthActions } from "../../authActions";
import { AuthFields } from "./AuthFields";
import { useAuthSubmit } from "./useAuthSubmit";

/** Everyday form: username + password sign-in. */
export function SignInForm({
  actions,
  className = "",
}: {
  actions: AuthActions;
  className?: string;
}) {
  const { t } = useTranslation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const { busy, errorText, onSubmit } = useAuthSubmit(() =>
    actions.signIn(username.trim(), password),
  );

  return (
    <form onSubmit={onSubmit} className={className}>
      <AuthFields
        username={username}
        password={password}
        passwordAutoComplete="current-password"
        onUsernameChange={setUsername}
        onPasswordChange={setPassword}
      />

      <button
        type="submit"
        disabled={busy}
        className="mt-6 w-full rounded-full bg-primary px-6 py-2.5 font-medium text-neutral-950 transition hover:bg-primary-strong disabled:opacity-50"
      >
        {busy ? t("login.working") : t("login.signIn")}
      </button>

      {errorText && (
        <p role="alert" className="mt-4 text-sm text-red-400">
          {errorText}
        </p>
      )}
    </form>
  );
}
