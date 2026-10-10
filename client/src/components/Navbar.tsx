import { useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { LogIn, LogOut, Pencil, Settings, Shield } from "lucide-react";
import whiteLogo from "../assets/logo-white.png";
import { isValidDisplayName } from "@amphi/shared/names";
import { signOut, useSessionUser } from "../auth";
import {
  announceDisplayNameChanged,
  ensureDisplayName,
  storeDisplayName,
} from "../displayName";
import { currentInstanceOrigin } from "../instance";

/**
 * The app-wide navbar (D1): where you are on the left (the
 * instance's host, port stripped — clicking goes home), who you are
 * on the right (admin link when the role says so, identity chip,
 * log in/out, settings). Every page renders it; the desktop's
 * first-run/offline picker gate is the deliberate exception — it
 * must work before anything here is loadable.
 */

/** Where this client talks to: the instance's host with the port
 * stripped (my-instance.duckdns.org:5555 reads as
 * my-instance.duckdns.org); the full origin rides the title for when
 * the port actually matters. */
function instanceHost(): { host: string; origin: string } {
  const origin = currentInstanceOrigin();

  // "" = a browser: the page's own origin IS the instance.
  if (origin === "") {
    return {
      host: window.location.hostname,
      origin: window.location.origin,
    };
  }

  return { host: new URL(origin).hostname, origin };
}

/** The visitor's chip: auto-name, the (visitor) tag, and the pencil
 * that renames in place — Enter commits, Escape cancels. Accounts
 * get no pencil: the username IS the display name. */
function VisitorChip() {
  const { t } = useTranslation();
  const [savedName, setSavedName] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [isEditing, setIsEditing] = useState(false);

  // Mint-on-render is idempotent (the second call reads what the
  // first wrote) — a visitor always has a name to show.
  const name = savedName ?? ensureDisplayName();

  function startEditing(): void {
    setDraft(name);
    setIsEditing(true);
  }

  function commit(): void {
    const trimmed = draft.trim();

    // Invalid drafts just keep editing — names are seeded valid, so
    // this only blocks clearing or overlong input.
    if (!isValidDisplayName(trimmed)) return;

    storeDisplayName(trimmed);
    setSavedName(trimmed);
    setIsEditing(false);
    announceDisplayNameChanged(trimmed);
  }

  if (isEditing) {
    return (
      <input
        type="text"
        autoFocus
        value={draft}
        maxLength={32}
        autoComplete="off"
        aria-label={t("navbar.displayName")}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape") setIsEditing(false);
        }}
        className="w-36 rounded-md border border-primary bg-neutral-900 px-2.5 py-1 text-sm text-neutral-100 outline-none"
      />
    );
  }

  return (
    <span className="flex items-center gap-1.5 text-sm text-neutral-300">
      <span>{name}</span> {t("navbar.visitor")}
      <button
        type="button"
        onClick={startEditing}
        aria-label={t("navbar.rename")}
        title={t("navbar.rename")}
        className="rounded p-1 text-neutral-500 transition hover:bg-neutral-800 hover:text-primary-strong"
      >
        <Pencil className="size-3.5" aria-hidden />
      </button>
    </span>
  );
}

/** Who you are on this instance. Pending shows a quiet placeholder
 * until the session resolves (no flashing "Log in" for signed-in
 * users, no half-states). */
function Identity() {
  const { isPending, user } = useSessionUser();

  if (isPending) {
    return (
      <span className="animate-pulse text-sm text-neutral-600" aria-hidden>
        ···
      </span>
    );
  }

  return user ? (
    <span className="text-sm font-medium text-neutral-200">{user.name}</span>
  ) : (
    <VisitorChip />
  );
}

/** Log in (a link to the login page) or log out (the real sign-out). */
function AuthAction() {
  const { t } = useTranslation();
  const { isPending, user } = useSessionUser();

  if (isPending) return null;

  return user ? (
    <button
      type="button"
      onClick={() => void signOut()}
      className="flex items-center gap-1.5 rounded-full border border-neutral-700 px-3.5 py-1.5 text-sm text-neutral-300 transition hover:border-neutral-500 hover:text-neutral-100"
    >
      <LogOut className="size-3.5" aria-hidden />
      {t("navbar.logOut")}
    </button>
  ) : (
    <Link
      to="/login"
      className="flex items-center gap-1.5 rounded-full border border-neutral-700 px-3.5 py-1.5 text-sm text-neutral-300 transition hover:border-primary hover:text-primary-strong"
    >
      <LogIn className="size-3.5" aria-hidden />
      {t("navbar.logIn")}
    </Link>
  );
}

export function Navbar() {
  const { t } = useTranslation();
  const { user } = useSessionUser();
  const { host, origin } = instanceHost();

  return (
    <header className="sticky top-0 z-30 flex h-14 w-full shrink-0 items-center justify-between gap-4 border-b border-neutral-800 bg-neutral-950 px-4 sm:px-6">
      <Link
        to="/"
        title={origin}
        className="flex min-w-0 items-center gap-2 text-neutral-200 transition hover:text-primary-strong"
      >
        <img src={whiteLogo} alt="" aria-hidden className="size-10 shrink-0" />
        <span className="truncate text-sm font-semibold tracking-tight">
          {host}
        </span>
      </Link>

      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        {user?.role === "admin" && (
          <Link
            to="/admin"
            className="hidden items-center gap-1.5 text-sm text-neutral-400 transition hover:text-primary-strong sm:flex"
          >
            <Shield className="size-3.5" aria-hidden />
            {t("navbar.admin")}
          </Link>
        )}

        <Identity />
        <AuthAction />

        <Link
          to="/settings"
          aria-label={t("navbar.settings")}
          title={t("navbar.settings")}
          className="rounded p-1.5 text-neutral-400 transition hover:bg-neutral-800 hover:text-primary-strong"
        >
          <Settings className="size-4" aria-hidden />
        </Link>
      </div>
    </header>
  );
}
