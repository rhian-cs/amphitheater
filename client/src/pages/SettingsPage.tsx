import { Link, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { isDesktopClient } from "../desktop";
import { InstanceChooser } from "./InstanceChooser";

/**
 * Settings, D3 shape — the page is deliberately small: which instance
 * the desktop shell talks to, and a way through to About. Everything
 * else it used to own moved out: the display name lives in the
 * navbar's pencil, the instance's host sits in the navbar's brand,
 * and the About card got its own page. Browsers (whose instance is
 * the origin they're browsing) get just the About link.
 */
export function SettingsPage() {
  const { t } = useTranslation();
  const desktop = isDesktopClient();
  const location = useLocation();
  const navigate = useNavigate();

  // A deep link opens /settings as the first history entry (key
  // "default") — nothing behind it to go back to, so the click
  // falls through to the link's own to="/". Any other key means
  // the user arrived from another page; history back returns there.
  const hasAppHistory = location.key !== "default";

  return (
    <main className="w-full max-w-md">
      <p>
        <Link
          to="/"
          onClick={(e) => {
            if (!hasAppHistory) return;
            e.preventDefault();
            navigate(-1);
          }}
          className="inline-flex items-center gap-1.5 text-sm text-neutral-400 transition hover:text-neutral-200"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("settings.back")}
        </Link>
      </p>

      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        {t("settings.title")}
      </h1>

      {desktop && (
        <section className="mt-8">
          <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
            {t("settings.instancesHeading")}
          </h2>
          <div className="mt-3">
            <InstanceChooser />
          </div>
        </section>
      )}

      <p className="mt-10">
        <Link to="/about" className="text-primary-strong underline">
          {t("settings.aboutLink")}
        </Link>
      </p>
    </main>
  );
}
