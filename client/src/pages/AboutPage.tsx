import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { version } from "../../package.json";
import { CURATED_CREDITS } from "../about/credits";
import { desktopBridge } from "../desktop";

/**
 * About & open-source licenses (§4.11 layer 3; D3: own page at
 * /about, linked from Settings): the one surface for attribution,
 * web and desktop alike. Generated license text is fetched (client
 * bundle licenses same-origin; the shell's notices over the bridge)
 * and the curated credits render below it. Dev builds have no
 * generated files yet — the page says so instead of pretending.
 */
export function AboutPage() {
  const { t } = useTranslation();
  const bridge = desktopBridge();
  const [bundleLicenses, setBundleLicenses] = useState<string | null>(null);
  const [notices, setNotices] = useState<string | null>(null);

  useEffect(() => {
    // Relative on purpose: works at /, /about, and app://shell/…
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
    <main className="w-full max-w-md">
      <p>
        <Link
          to="/settings"
          className="inline-flex items-center gap-1.5 text-sm text-neutral-400 transition hover:text-neutral-200"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("about.backSettings")}
        </Link>
      </p>

      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        {t("about.title")}
      </h1>

      <p className="mt-3 text-sm text-neutral-300">
        {bridge
          ? t("about.versionDesktop", { version, shell: bridge.appVersion })
          : t("about.version", { version })}
      </p>

      <details className="mt-4">
        <summary className="cursor-pointer text-sm text-primary-strong">
          {t("about.licenses")}
        </summary>
        <LicenseText text={bundleLicenses} />
      </details>

      {bridge && notices !== null && notices !== "" && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-primary-strong">
            {t("about.notices")}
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
    </main>
  );
}

function LicenseText({ text }: { text: string | null }) {
  const { t } = useTranslation();

  if (text === null) {
    return (
      <p className="mt-2 text-xs text-neutral-500">
        {t("about.licensesMissing")}
      </p>
    );
  }
  return (
    <pre className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900/60 p-3 text-left text-xs whitespace-pre-wrap text-neutral-300">
      {text}
    </pre>
  );
}
