import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { LogIn, LogOut, Menu, Pencil, Settings, Shield } from "lucide-react";
import { isValidDisplayName } from "@amphi/shared/names";
import { signOut, useSessionUser } from "../auth";
import {
  announceDisplayNameChanged,
  ensureDisplayName,
  storeDisplayName,
} from "../displayName";

/** Shared styling for a panel row: an icon + label line with a
 touch target sized for phones. */
const PANEL_ROW_CLASS =
  "flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-neutral-300 transition hover:bg-neutral-800 hover:text-primary-strong";

/** Outside-pointerdown + Escape → close, while open. Same contract
 * as the room Popover's hook; kept local because the navbar panel
 * also closes on navigation, which the room popover has no need
 * for — if a shared primitive is ever wanted, promote both to a
 * dependency then, not half-share a hook across folders. */
function usePanelDismiss(
  isOpen: boolean,
  onClose: () => void,
): React.RefObject<HTMLDivElement | null> {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    function onPointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) onClose();
    }

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  return rootRef;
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
          if (event.key === "Escape") {
            // Nested dismissal: the input's Escape cancels the edit
            // only — the panel (if any) stays for a second press.
            event.stopPropagation();
            setIsEditing(false);
          }
        }}
        className="w-full rounded-md border border-primary bg-neutral-900 px-2.5 py-1 text-sm text-neutral-100 outline-none sm:w-36"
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

/** Log in (a link to the login page) or log out (the real sign-out)
 * — the desktop pill. */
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

/** The same log in/out action as AuthAction, laid out as a
 full-width panel row for touch. */
function PanelAuthRow({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { isPending, user } = useSessionUser();

  if (isPending) return null;

  return user ? (
    <button
      type="button"
      onClick={() => {
        void signOut();
        onClose();
      }}
      className={PANEL_ROW_CLASS}
    >
      <LogOut className="size-4 shrink-0" aria-hidden />
      {t("navbar.logOut")}
    </button>
  ) : (
    <Link to="/login" onClick={onClose} className={PANEL_ROW_CLASS}>
      <LogIn className="size-4 shrink-0" aria-hidden />
      {t("navbar.logIn")}
    </Link>
  );
}

/**
 * The navbar's right side, mobile-first: the base layout IS the
 * phone — every item (identity, admin, settings, log in/out) sits
 * in a panel behind a hamburger — and `sm:` is the desktop
 * enhancement that swaps the panel for the classic inline row. Both
 * lists are built from the same item components, so a new item
 * lands in both at once (AGENTS.md rule 10: mobile-first).
 */
export function NavbarMenu() {
  const { t } = useTranslation();
  const { user } = useSessionUser();
  const [isOpen, setIsOpen] = useState(false);

  const closePanel = () => setIsOpen(false);
  const rootRef = usePanelDismiss(isOpen, closePanel);

  return (
    <>
      {/* Mobile (base): the hamburger and its panel. */}
      <div ref={rootRef} className="relative sm:hidden">
        <button
          type="button"
          aria-label={t("navbar.menu")}
          title={t("navbar.menu")}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onClick={() => setIsOpen((was) => !was)}
          className="rounded p-1.5 text-neutral-400 transition hover:bg-neutral-800 hover:text-primary-strong"
        >
          <Menu className="size-5" aria-hidden />
        </button>

        {isOpen && (
          <div
            role="dialog"
            aria-label={t("navbar.menu")}
            className="absolute right-0 top-full z-40 mt-2 w-64 rounded-lg border border-neutral-700 bg-neutral-900 py-2 shadow-xl"
          >
            <div className="border-b border-neutral-800 px-4 py-3">
              <Identity />
            </div>

            <nav className="flex flex-col">
              {user?.role === "admin" && (
                <Link
                  to="/admin"
                  onClick={closePanel}
                  className={PANEL_ROW_CLASS}
                >
                  <Shield className="size-4 shrink-0" aria-hidden />
                  {t("navbar.admin")}
                </Link>
              )}

              <Link
                to="/settings"
                onClick={closePanel}
                className={PANEL_ROW_CLASS}
              >
                <Settings className="size-4 shrink-0" aria-hidden />
                {t("navbar.settings")}
              </Link>

              <PanelAuthRow onClose={closePanel} />
            </nav>
          </div>
        )}
      </div>

      {/* Desktop (sm and up): the inline row. */}
      <div className="hidden min-w-0 items-center gap-4 sm:flex">
        {user?.role === "admin" && (
          <Link
            to="/admin"
            className="flex items-center gap-1.5 text-sm text-neutral-400 transition hover:text-primary-strong"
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
    </>
  );
}
