import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop";
import { InstanceChooser } from "./InstanceChooser";

/**
 * First-run desktop screen — and, per 5b-2, the offline screen: which
 * Amphitheater should this shell talk to? No default, no guessing
 * (spec: the user names their instance). The list + add form live in
 * InstanceChooser, shared with Settings.
 */
export function InstancePicker({
  offlineOrigin = null,
  onDismiss = null,
}: {
  /** Set when the shell booted against an unreachable instance. */
  offlineOrigin?: string | null;
  /** "Continue anyway" — only meaningful in the offline case. */
  onDismiss?: (() => void) | null;
}) {
  const { t } = useTranslation();
  const shell = desktopBridge();

  return (
    <main className="w-full max-w-md text-center">
      <h1 className="text-3xl font-semibold tracking-tight">
        {t("picker.title")}
      </h1>
      <p className="mt-3 text-neutral-400">{t("picker.body")}</p>

      {offlineOrigin !== null && (
        <div
          role="alert"
          className="mt-6 rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-left"
        >
          <p className="text-sm font-medium text-red-300">
            {t("picker.offlineTitle", { origin: offlineOrigin })}
          </p>
          <p className="mt-1 text-xs text-neutral-400">
            {t("picker.offlineBody")}
          </p>
          {onDismiss !== null && (
            <button
              type="button"
              onClick={onDismiss}
              className="mt-2 text-xs text-primary-strong underline"
            >
              {t("picker.offlineContinue")}
            </button>
          )}
        </div>
      )}

      <div className="mt-8">
        <InstanceChooser />
      </div>

      {shell && (
        <p className="mt-12 text-xs text-neutral-600">
          {t("picker.versionNote", { version: shell.appVersion })}
        </p>
      )}
    </main>
  );
}
