import { Link } from "react-router";
import whiteLogo from "../assets/logo-white.png";
import { currentInstanceOrigin } from "../instance";
import { NavbarMenu } from "./NavbarMenu";

/**
 * The app-wide navbar (D1): where you are on the left (the
 * instance's host, port stripped — clicking goes home); the right
 * side (identity, admin, settings, auth) is NavbarMenu's —
 * mobile-first, behind a hamburger below `sm`, inline from `sm` up.
 * Every page renders it; the desktop's first-run/offline picker
 * gate is the deliberate exception — it must work before anything
 * here is loadable.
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

export function Navbar() {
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

      <NavbarMenu />
    </header>
  );
}
