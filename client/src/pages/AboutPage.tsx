import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { version } from "../../package.json";
import { BackLink } from "../components/BackLink";

/**
 * About & open-source licenses (§4.11 layer 3; D3: own page at
 * /about, linked from Settings): the one surface for attribution.
 * Generated license text is fetched same-origin and rendered under
 * the details toggle. Dev builds have no generated file yet — the
 * page says so instead of pretending.
 */
export function AboutPage() {
  const { t } = useTranslation();
  const [bundleLicenses, setBundleLicenses] = useState<string | null>(null);

  useEffect(() => {
    // Relative on purpose: works at / and /about alike.
    fetch("third-party-licenses.txt")
      .then((r) => (r.ok ? r.text() : null))
      .catch(() => null)
      .then(setBundleLicenses);
  }, []);

  return (
    <main className="w-full max-w-md">
      <p>
        <BackLink to="/settings" label={t("about.backSettings")} />
      </p>

      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        {t("about.title")}
      </h1>

      <p className="mt-3 text-sm text-neutral-300">
        {t("about.version", { version })}
      </p>

      <details className="mt-4">
        <summary className="cursor-pointer text-sm text-primary-strong">
          {t("about.licenses")}
        </summary>
        <LicenseText text={bundleLicenses} />
      </details>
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
