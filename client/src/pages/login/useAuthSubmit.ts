import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import type { AuthResult } from "../../authActions";
import { copyKeyForAuthFailure } from "../../authErrors";

/**
 * Shared form plumbing for the two auth forms: first submission wins,
 * failure codes become typed copy, success navigates home.
 */
export function useAuthSubmit(run: () => Promise<AuthResult>): {
  busy: boolean;
  errorText: string | null;
  onSubmit: (event: FormEvent) => void;
} {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Extract<
    AuthResult,
    { ok: false }
  > | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();

    if (busy) {
      return;
    }

    setBusy(true);
    setFailure(null);

    // No rejection may ever leave the form stuck on "Working…" —
    // run()'s implementations catch their own network errors, but
    // the hook stays panic-proof anyway.
    let result: AuthResult;

    try {
      result = await run();
    } catch {
      result = { ok: false, code: "UNEXPECTED" };
    }

    if (result.ok) {
      navigate("/");
      return;
    }

    setFailure(result);
    setBusy(false);
  }

  return {
    busy,
    errorText: failure ? t(copyKeyForAuthFailure(failure)) : null,
    onSubmit,
  };
}
