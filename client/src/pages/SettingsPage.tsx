import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { isValidDisplayName } from "@amphi/shared/names";
import { ensureDisplayName, storeDisplayName } from "../displayName";
import { isDesktopClient } from "../desktop";
import { currentInstanceOrigin } from "../instance";
import { InstanceChooser } from "./InstanceChooser";
import { AboutCard } from "./AboutCard";

/**
 * Settings: your identity, and — desktop only — which instance it
 * belongs to. Browsers are served *by* their instance, so for them
 * this page is just the name editor.
 */
export function SettingsPage() {
  const { t } = useTranslation();
  const desktop = isDesktopClient();
  const instanceOrigin = currentInstanceOrigin();
  const [name, setName] = useState(() => ensureDisplayName());
  const [nameError, setNameError] = useState(false);
  const [saved, setSaved] = useState(false);

  function onSave(event: FormEvent) {
    event.preventDefault();

    if (!isValidDisplayName(name)) {
      setSaved(false);
      setNameError(true);
      return;
    }

    storeDisplayName(name);
    setNameError(false);
    setSaved(true);
  }

  return (
    <main className="w-full max-w-md">
      <h1 className="text-2xl font-semibold tracking-tight">
        {t("settings.title")}
      </h1>

      <section className="mt-8">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
          {t("settings.instanceHeading")}
        </h2>

        {desktop ? (
          <div className="mt-3 text-sm text-neutral-300">
            <p>{t("settings.instanceCurrent", { origin: instanceOrigin })}</p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-neutral-400">
            {t("settings.webClient", { origin: window.location.origin })}
          </p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
          {t("settings.nameHeading")}
        </h2>

        <form onSubmit={onSave} className="mt-3 flex gap-2">
          <input
            type="text"
            aria-label={t("settings.nameHeading")}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
            className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 outline-none focus:border-primary"
          />
          <button
            type="submit"
            className="rounded-full bg-primary px-5 py-2 font-medium text-neutral-950 transition hover:bg-primary-strong"
          >
            {t("settings.save")}
          </button>
        </form>

        {desktop && (
          <div className="mt-6">
            <InstanceChooser />
          </div>
        )}

        <p className="mt-2 text-xs text-neutral-500">
          {t("settings.nameHelp")}
        </p>

        {nameError && (
          <p role="alert" className="mt-2 text-sm text-red-400">
            {t("settings.nameInvalid")}
          </p>
        )}
        {saved && (
          <p role="status" className="mt-2 text-sm text-green-400">
            {t("settings.saved")}
          </p>
        )}
      </section>

      <AboutCard />

      <p className="mt-12 text-sm text-neutral-500">
        <Link to="/" className="text-primary-strong underline">
          {t("settings.back")}
        </Link>
      </p>
    </main>
  );
}
