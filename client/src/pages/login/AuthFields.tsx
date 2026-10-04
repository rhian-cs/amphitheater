import { useTranslation } from "react-i18next";

/** Username + password pair shared by the two auth forms. */
export function AuthFields({
  username,
  password,
  passwordAutoComplete,
  onUsernameChange,
  onPasswordChange,
}: {
  username: string;
  password: string;
  passwordAutoComplete: "current-password" | "new-password";
  onUsernameChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <label className="mt-4 block text-left text-sm text-neutral-300">
        {t("login.username")}
        <input
          value={username}
          onChange={(event) => onUsernameChange(event.target.value)}
          autoComplete="username"
          required
          className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-neutral-100"
        />
      </label>
      <label className="mt-4 block text-left text-sm text-neutral-300">
        {t("login.password")}
        <input
          type="password"
          value={password}
          onChange={(event) => onPasswordChange(event.target.value)}
          autoComplete={passwordAutoComplete}
          required
          minLength={8}
          className="mt-1 w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2 text-neutral-100"
        />
      </label>
    </>
  );
}
