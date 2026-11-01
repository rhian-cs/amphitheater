import { useTranslation } from "react-i18next";
import {
  SHARE_PROFILES,
  SHARE_PROFILE_IDS,
  screenCapability,
  type ShareProfileId,
} from "../../media/shareProfile";

/**
 * The quality picker, in the pre-share dialog. Names live in i18n;
 * preset values live in media/shareProfile.ts. Every option is
 * always pickable (user call — no disabling); the screen facts only
 * drive the "best quality" annotation on 1080p60 for exactly-1080p
 * screens.
 */
export function ProfileSelect({
  profileId,
  onChange,
  capability = screenCapability(),
}: {
  profileId: ShareProfileId;
  onChange: (id: ShareProfileId) => void;
  /** The screen facts the options are gated on — injectable for tests. */
  capability?: { above1080p: boolean; exactly1080p: boolean };
}) {
  const { t } = useTranslation();

  function labelFor(id: ShareProfileId): string {
    // 1080p60 is the ceiling on an exactly-1080p screen — say so.
    if (id === "1080p60" && capability.exactly1080p) {
      return t("room.live.share.profiles.1080p60best");
    }

    return t(`room.live.share.profiles.${id}`);
  }

  return (
    <label className="block w-full text-sm text-neutral-300">
      <span className="text-xs font-medium uppercase tracking-wide text-neutral-500">
        {t("room.live.share.profileLabel")}
      </span>
      <select
        value={profileId}
        onChange={(event) => {
          const next = event.target.value;

          if (next in SHARE_PROFILES) {
            onChange(next as ShareProfileId);
          }
        }}
        className="mt-1.5 w-full min-w-0 rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-2 text-neutral-100 outline-none focus:border-primary"
      >
        {SHARE_PROFILE_IDS.map((id) => (
          <option key={id} value={id}>
            {labelFor(id)}
          </option>
        ))}
      </select>
    </label>
  );
}
