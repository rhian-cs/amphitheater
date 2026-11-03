import { Link } from "react-router";
import whiteLogo from "../assets/logo-white.png";
import { NavbarMenu } from "./NavbarMenu";

/**
 * The app-wide navbar (D1): where you are on the left (this
 * instance's host, port stripped — clicking goes home); the right
 * side (identity, admin, settings, auth) is NavbarMenu's —
 * mobile-first, behind a hamburger below `sm`, inline from `sm` up.
 */

/** Where this client talks to: the page's own host with the port
 * stripped (my-instance.duckdns.org:5555 reads as
 * my-instance.duckdns.org); the full origin rides the title for when
 * the port actually matters. */
function instanceHost(): { host: string; origin: string } {
  return {
    host: window.location.hostname,
    origin: window.location.origin,
  };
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
