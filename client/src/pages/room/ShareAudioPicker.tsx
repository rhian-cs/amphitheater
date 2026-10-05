import { useTranslation } from "react-i18next";
import type { DesktopAudioApp } from "@amphi/shared/desktop";
import { audioAppKey, type ShareAudioMode } from "../../media/shareAudio";

/**
 * The desktop shell's per-app audio choice (5c): none / all / pick,
 * with a live checklist of apps actually playing audio. The names
 * are comm/binary-resolved by the shell (real app names, never
 * Chromium's stream naming). Purely presentational — the choice
 * lives in useAppAudioChoice.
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

function ModeRadios({
  mode,
  onModeChange,
}: {
  mode: ShareAudioMode;
  onModeChange: (mode: ShareAudioMode) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-center gap-4">
      {MODES.map(({ value, key }) => (
        <label key={value} className="flex cursor-pointer items-center gap-1.5">
          <input
            type="radio"
            name="share-audio"
            value={value}
            checked={mode === value}
            onChange={() => onModeChange(value)}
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
        />
        {app.name}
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
    <div className="max-h-40 w-full max-w-xs overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900/60 p-2">
      {rows.length > 0 ? (
        <ul className="flex flex-col items-start gap-1">{rows}</ul>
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
    <fieldset className="flex flex-col items-center gap-2 text-sm text-neutral-300">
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
