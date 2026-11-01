import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import type { DesktopAudioApp } from "@amphi/shared/desktop";
import { audioAppKey, type ShareAudioMode } from "../../media/shareAudio";

/**
 * The desktop shell's per-app audio choice (5c): none / all / pick,
 * with a live checklist of apps actually playing audio. The names
 * are comm/binary-resolved by the shell (real app names, never
 * Chromium's stream naming). Purely presentational — the choice
 * lives in useAppAudioChoice.
 *
 * The radios and checkboxes are native inputs wearing app skin: the
 * input stays in the layout (sr-only) so keyboard focus, form state
 * and AT keep working, while a sibling span draws the visual —
 * dark track, amber when checked, focus ring and hover through
 * peer-* so the hidden input drives it all.
 */
export type ShareAudioPickerProps = {
  /** null = not a Linux desktop shell; the picker hides. */
  apps: DesktopAudioApp[] | null;
  mode: ShareAudioMode;
  /** Checked app keys (audioAppKey), resolved to taps at Share time. */
  picked: readonly string[];
  onModeChange: (mode: ShareAudioMode) => void;
  onToggleApp: (key: string) => void;
  /** Manual re-enumeration — the escape hatch when a stream raced
   *  the shell's boot enumeration (paused app, late start). */
  onRefresh: () => void;
};

const MODES = [
  { value: "none", key: "room.live.share.audio.none" },
  { value: "all", key: "room.live.share.audio.all" },
  { value: "pick", key: "room.live.share.audio.pick" },
] as const satisfies readonly { value: ShareAudioMode; key: string }[];

/** Visual classes every peer span shares, whatever its state. */
const CONTROL_VISUAL_SHARED =
  "size-4 shrink-0 peer-focus-visible:ring-2 peer-focus-visible:ring-primary " +
  "peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-neutral-900";

function ModeRadios({
  mode,
  onModeChange,
}: {
  mode: ShareAudioMode;
  onModeChange: (mode: ShareAudioMode) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      {MODES.map(({ value, key }) => (
        // One line per name, always — the row wraps whole labels.
        <label
          key={value}
          className="flex cursor-pointer items-center gap-2 whitespace-nowrap"
        >
          <input
            type="radio"
            name="share-audio"
            value={value}
            checked={mode === value}
            onChange={() => onModeChange(value)}
            className="peer sr-only"
          />
          {/* Checked = a 5px amber ring: fixed size + border-box means
              the wider border grows inward — a dot, no layout shift. */}
          <span
            aria-hidden
            className={
              `${CONTROL_VISUAL_SHARED} rounded-full border transition ` +
              (mode === value
                ? "border-[5px] border-primary"
                : "border-2 border-neutral-600 bg-neutral-900 peer-hover:border-neutral-400")
            }
          />
          {t(key)}
        </label>
      ))}
    </div>
  );
}

function AppRow({
  app,
  checked,
  onToggle,
}: {
  app: DesktopAudioApp;
  checked: boolean;
  onToggle: (key: string) => void;
}) {
  const key = audioAppKey(app);

  return (
    <li className="w-full">
      <label className="flex w-full cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={() => onToggle(key)}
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
      </label>
    </li>
  );
}

function AppList({
  apps,
  picked,
  onToggle,
}: {
  apps: DesktopAudioApp[];
  picked: readonly string[];
  onToggle: (key: string) => void;
}) {
  const { t } = useTranslation();

  const rows = apps.map((app) => (
    <AppRow
      key={audioAppKey(app)}
      app={app}
      checked={picked.includes(audioAppKey(app))}
      onToggle={onToggle}
    />
  ));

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
  mode,
  picked,
  onModeChange,
  onToggleApp,
  onRefresh,
}: ShareAudioPickerProps) {
  const { t } = useTranslation();

  return (
    <fieldset className="flex w-full flex-col gap-2.5 text-sm text-neutral-300">
      <legend className="flex items-center gap-3 text-neutral-400">
        {t("room.live.share.audio.legend")}
        <button
          type="button"
          onClick={onRefresh}
          className="rounded px-2 py-0.5 text-xs text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
        >
          {t("room.live.share.audio.refresh")}
        </button>
      </legend>

      <ModeRadios mode={mode} onModeChange={onModeChange} />

      {mode === "pick" && apps && (
        <AppList apps={apps} picked={picked} onToggle={onToggleApp} />
      )}
    </fieldset>
  );
}
