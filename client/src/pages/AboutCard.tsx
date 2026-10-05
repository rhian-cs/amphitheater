import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { version } from "../../package.json";
import { CURATED_CREDITS } from "../about/credits";
import { desktopBridge } from "../desktop";

/**
 * About & open-source licenses (§4.11 layer 3): the one surface for
 * attribution, web and desktop alike. Generated license text is
 * fetched (client bundle licenses same-origin; the shell's notices
 * over the bridge) and the curated credits render below it. Dev
 * builds have no generated files yet — the card says so instead of
 * pretending.
 */
export function AboutCard() {
  const { t } = useTranslation();
  const bridge = desktopBridge();
  const [bundleLicenses, setBundleLicenses] = useState<string | null>(null);
  const [notices, setNotices] = useState<string | null>(null);

  useEffect(() => {
    // Relative on purpose: works at /, /settings, and app://shell/…
    fetch("third-party-licenses.txt")
      .then((r) => (r.ok ? r.text() : null))
      .catch(() => null)
      .then(setBundleLicenses);
    bridge?.getDesktopNotices().then(
      (text) => setNotices(text),
      () => setNotices(null),
    );
  }, [bridge]);

  return (
    <section className="mt-10">
      <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
        {t("settings.about.heading")}
      </h2>

      <p className="mt-3 text-sm text-neutral-300">
        {bridge
          ? t("settings.about.versionDesktop", {
              version,
              shell: bridge.appVersion,
            })
          : t("settings.about.version", { version })}
      </p>

      <details className="mt-4">
        <summary className="cursor-pointer text-sm text-primary-strong">
          {t("settings.about.licenses")}
        </summary>
        <LicenseText text={bundleLicenses} />
      </details>

      {bridge && notices !== null && notices !== "" && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-primary-strong">
            {t("settings.about.notices")}
          </summary>
          <LicenseText text={notices} />
        </details>
      )}

      {bridge && (
        <ul className="mt-4 flex flex-col gap-2 text-left">
          {CURATED_CREDITS.filter((c) => c.desktopOnly).map((credit) => (
            <li key={credit.name}>
              <p className="text-sm font-medium text-neutral-200">
                {credit.name}
              </p>
              <p className="text-xs text-neutral-400">{credit.note}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LicenseText({ text }: { text: string | null }) {
  const { t } = useTranslation();

  if (text === null) {
    return (
      <p className="mt-2 text-xs text-neutral-500">
        {t("settings.about.licensesMissing")}
      </p>
    );
  }
  return (
    <pre className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900/60 p-3 text-left text-xs whitespace-pre-wrap text-neutral-300">
      {text}
    </pre>
  );
}
