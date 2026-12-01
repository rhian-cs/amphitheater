import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import type { DesktopAudioApp } from "@amphi/shared/appaudio";
import { audioAppKey } from "../../media/shareAudio";

/**
 * The per-app audio choice (5c): a live checklist of apps actually
 * playing audio — checked apps are tapped, unchecked aren't, nothing
 * checked is no app audio. The names are comm/binary-resolved by the
 * Audio Layer (real app names, never Chromium's stream naming).
 * Purely presentational — the choice lives in useAppAudioChoice.
 *
 * The checkboxes are native inputs wearing app skin: the input stays
 * in the layout (sr-only) so keyboard focus, form state and AT keep
 * working, while a sibling span draws the visual — dark track, amber
 * when checked, focus ring and hover through peer-* so the hidden
 * input drives it all.
 */
export type ShareAudioPickerProps = {
  /** null = no audio-capable bridge; the picker hides. */
  apps: DesktopAudioApp[] | null;
  /** Checked app keys (audioAppKey), resolved to taps at Share time. */
  picked: readonly string[];
  onToggleApp: (key: string) => void;
  /** Manual re-enumeration — the escape hatch when a stream raced
   *  the layer's boot enumeration (paused app, late start). */
  onRefresh: () => void;
  /** App keys tapped by one of this sharer's live streams (v7):
   *  those rows are disabled with a hint — no two streams tap the
   *  same app — and read unchecked even if picked. */
  inUse?: readonly string[];
};

/** Visual classes every peer span shares, whatever its state. */
const CONTROL_VISUAL_SHARED =
  "size-4 shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-primary " +
  "peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-neutral-900";

function AppRow({
  app,
  checked,
  taken,
  onToggle,
}: {
  app: DesktopAudioApp;
  checked: boolean;
  /** Tapped by a live stream (v7): disabled, unchecked, with a hint. */
  taken: boolean;
  onToggle: (key: string) => void;
}) {
  const { t } = useTranslation();
  const key = audioAppKey(app);

  return (
    <li className="w-full">
      <label
        className={
          "flex w-full items-center gap-2 " +
          (taken ? "cursor-not-allowed opacity-60" : "cursor-pointer")
        }
      >
        <input
          type="checkbox"
          checked={checked}
          disabled={taken}
          // Disabled already blocks a real click; the guard makes it
          // true for any event source (scripts, fireEvent).
          onChange={() => {
            if (!taken) onToggle(key);
          }}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className={
            `${CONTROL_VISUAL_SHARED} flex items-center justify-center rounded border-2 transition ` +
            (checked
              ? "border-primary bg-primary text-neutral-950"
              : "border-neutral-600 bg-neutral-900 peer-hover:border-neutral-400")
          }
        >
          {checked && <Check className="size-3" strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1 truncate">{app.name}</span>
        {taken && (
          <span className="shrink-0 text-xs text-neutral-500">
            {t("room.live.share.audio.inUse")}
          </span>
        )}
      </label>
    </li>
  );
}

function AppList({
  apps,
  picked,
  inUse = [],
  onToggle,
}: {
  apps: DesktopAudioApp[];
  picked: readonly string[];
  inUse?: readonly string[];
  onToggle: (key: string) => void;
}) {
  const { t } = useTranslation();
  const taken = new Set(inUse);

  const rows = apps.map((app) => {
    const key = audioAppKey(app);

    return (
      <AppRow
        key={key}
        app={app}
        // A taken app reads unchecked even if picked: the pick is
        // kept for later streams, but THIS dialog can't tap it.
        checked={picked.includes(key) && !taken.has(key)}
        taken={taken.has(key)}
        onToggle={onToggle}
      />
    );
  });

  return (
    <div className="max-h-40 w-full overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900/60 p-2">
      {rows.length > 0 ? (
        <ul className="flex w-full flex-col items-start gap-1.5">{rows}</ul>
      ) : (
        <p className="text-neutral-500">{t("room.live.share.audio.empty")}</p>
      )}
    </div>
  );
}

export function ShareAudioPicker({
  apps,
  picked,
  onToggleApp,
  onRefresh,
  inUse,
}: ShareAudioPickerProps) {
  const { t } = useTranslation();

  return (
    <fieldset className="flex w-full flex-col gap-2.5 text-sm text-neutral-300">
      <legend className="mb-1.5 flex items-center gap-3 text-xs font-medium uppercase tracking-wide text-neutral-500">
        {t("room.live.share.audio.legend")}
        <button
          type="button"
          onClick={onRefresh}
          className="rounded px-2 py-0.5 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
        >
          {t("room.live.share.audio.refresh")}
        </button>
      </legend>

      {apps && (
        <AppList
          apps={apps}
          picked={picked}
          inUse={inUse}
          onToggle={onToggleApp}
        />
      )}
    </fieldset>
  );
}
