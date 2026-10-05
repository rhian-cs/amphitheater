import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { createRoom, RoomCapacityError } from "../api";
import { signOut, useSessionUser } from "../auth";
import { isDesktopClient } from "../desktop";
import { ChangeInstanceButton } from "./ChangeInstanceButton";

/**
 * The lobby. Signed-in visitors mint rooms; anonymous ones are
 * join-only (3d) — a link is still the only thing a watcher needs.
 */
export function Landing() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isPending, user } = useSessionUser();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"full" | "unreachable" | null>(null);

  async function onNewRoom() {
    setBusy(true);
    setError(null);

    try {
      const room = await createRoom();
      navigate(`/r/${room.id}`);
    } catch (err) {
      setError(err instanceof RoomCapacityError ? "full" : "unreachable");
      setBusy(false);
    }
  }

  return (
    <main className="w-full max-w-md text-center">
      <h1 className="text-4xl font-semibold tracking-tight">
        {t("landing.title")}
      </h1>
      <p className="mt-3 text-neutral-400">{t("landing.tagline")}</p>

      {isPending ? (
        <p className="mt-8 text-neutral-500">{t("landing.loading")}</p>
      ) : user ? (
        <>
          <button
            type="button"
            onClick={onNewRoom}
            disabled={busy}
            className="mt-8 rounded-full bg-primary px-6 py-2.5 font-medium text-neutral-950 transition hover:bg-primary-strong disabled:opacity-50"
          >
            {busy ? t("landing.creating") : t("landing.create")}
          </button>

          <p className="mt-6 text-sm text-neutral-500">
            {t("landing.signedInAs", { name: user.name })}{" "}
            <button
              type="button"
              onClick={() => void signOut()}
              className="text-primary-strong underline"
            >
              {t("landing.signOut")}
            </button>
            {user.role === "admin" && (
              <>
                {" · "}
                <Link to="/admin" className="text-primary-strong underline">
                  {t("admin.link")}
                </Link>
              </>
            )}
          </p>
        </>
      ) : (
        <p className="mt-8 text-sm text-neutral-400">
          {t("landing.authRequired")}{" "}
          <Link to="/login" className="text-primary-strong underline">
            {t("landing.signIn")}
          </Link>
        </p>
      )}

      <p className="mt-10 text-sm text-neutral-600">
        <Link to="/settings" className="text-primary-strong underline">
          {t("settings.link")}
        </Link>
      </p>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-400">
          {t(
            error === "full" ? "landing.errorFull" : "landing.errorUnreachable",
          )}{" "}
          {/* The unreachable case may be a wrong/dead instance choice —
              only the desktop can do anything about that. */}
          {error === "unreachable" && isDesktopClient() && (
            <ChangeInstanceButton />
          )}
        </p>
      )}
    </main>
  );
}
