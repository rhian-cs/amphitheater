import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { BackLink } from "../components/BackLink";
import { LayerStatusCard } from "./LayerStatusCard";

/**
 * Settings, D3 shape — the page is deliberately small: the Audio
 * Layer diagnostic card and a way through to About. Everything else
 * it used to own moved out: the display name lives in the navbar's
 * pencil, the instance's host sits in the navbar's brand, and the
 * About card got its own page.
 */
export function SettingsPage() {
  const { t } = useTranslation();

  return (
    <main className="w-full max-w-md">
      <p>
        <BackLink to="/" label={t("settings.back")} />
      </p>

      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        {t("settings.title")}
      </h1>

      <div className="mt-8">
        <LayerStatusCard />
      </div>

      <p className="mt-10">
        <Link to="/about" className="text-primary-strong underline">
          {t("settings.aboutLink")}
        </Link>
      </p>
    </main>
  );
}
