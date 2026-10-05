import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { authActions, type AuthActions } from "../../authActions";
import { SignInForm } from "./SignInForm";
import { SetupForm } from "./SetupForm";

/**
 * The login page, which on a fresh instance is the setup page: while
 * no account exists, the form creates the administrator; afterwards
 * it is a plain sign-in (registration is closed — accounts are made
 * by an admin, never self-serve).
 */
export function LoginPage({ actions = authActions }: { actions?: AuthActions }) {
  const { t } = useTranslation();
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;

    actions.needsSetup().then(
      (value) => {
        if (active) setNeedsSetup(value);
      },
      () => {
        if (active) setNeedsSetup(false);
      },
    );

    return () => {
      active = false;
    };
  }, [actions]);

  return (
    <main className="w-full max-w-md text-center">
      {needsSetup === null ? (
        <p className="text-neutral-400">{t("login.checking")}</p>
      ) : needsSetup ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("login.setupTitle")}
          </h1>
          <p className="mt-3 text-neutral-400">{t("login.setupBlurb")}</p>
          <SetupForm actions={actions} className="mt-8" />
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("login.signInTitle")}
          </h1>
          <SignInForm actions={actions} className="mt-8" />
        </>
      )}

      <p className="mt-8 text-sm text-neutral-500">
        <Link to="/" className="text-primary-strong underline">
          {t("login.back")}
        </Link>
      </p>
    </main>
  );
}
