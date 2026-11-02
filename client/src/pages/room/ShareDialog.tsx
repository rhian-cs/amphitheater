import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { ShareProfileId } from "../../media/shareProfile";
import { ProfileSelect } from "./ProfileSelect";
import { LayerConnect, type LayerConnectProps } from "./LayerConnect";
import {
  ShareAudioPicker,
  type ShareAudioPickerProps,
} from "./ShareAudioPicker";

/**
 * The pre-share dialog: quality and app audio chosen at the moment
 * of sharing, not ahead of time — the choices can't be forgotten
 * because they're the last thing before the capture. A native
 * <dialog> on the ConfirmDialog pattern: showModal() brings
 * the modal focus trap, Escape (the "cancel" event) and the backdrop
 * for free; a click on the backdrop closes like Cancel. The picks
 * persist on change through the same hooks the old header popovers
 * used; confirm closes and hands off to the share start, cancel
 * closes quietly.
 *
 * App audio comes from whichever bridge is live — the shell's
 * picker, or (browsers) the Audio Layer's connect offer (Task 12).
 */
export function ShareDialog({
  profileId,
  onProfileChange,
  audio,
  layer,
  onConfirm,
  onCancel,
}: {
  profileId: ShareProfileId;
  onProfileChange: (id: ShareProfileId) => void;
  /** The connected bridge's per-app audio choice; apps null means no bridge yet. */
  audio?: ShareAudioPickerProps;
  /** The Audio Layer offer when no bridge is connected (browsers). */
  layer?: LayerConnectProps;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // StrictMode remounts effects in dev; showModal on an already-open
    // dialog throws, so guard on `open`.
    const dialog = ref.current;

    if (dialog && !dialog.open) dialog.showModal();
  });

  // Opening the dialog IS the share click's gesture: an idle layer
  // starts connecting now so the picker fills while quality is
  // chosen. Kick once per open — a cancelled connect lands back in
  // idle, and re-kicking on re-render would undo the cancel.
  const kickedRef = useRef(false);

  useEffect(() => {
    if (layer && !kickedRef.current && layer.state === "idle") {
      kickedRef.current = true;
      layer.onConnect();
    }
  }, [layer]);

  return (
    <dialog
      ref={ref}
      aria-label={t("room.live.share.dialog.title")}
      // Escape arrives as "cancel": swallow the native close so every
      // dismissal funnels through the parent's state.
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      // A click on the backdrop lands on the dialog ELEMENT itself
      // (the ::backdrop pseudo never receives events), so target ===
      // currentTarget means "outside the panel" — close. Content
      // clicks carry deeper targets; the panel visuals live on an
      // inner div so no padding zone of the panel masquerades as
      // backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      className="m-auto w-[min(28rem,90vw)] bg-transparent backdrop:bg-black/60"
    >
      <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-5 text-left">
        <h2 className="text-base font-semibold text-neutral-100">
          {t("room.live.share.dialog.title")}
        </h2>

        <div className="mt-4 flex flex-col gap-4">
          <ProfileSelect profileId={profileId} onChange={onProfileChange} />

          {audio && audio.apps !== null ? (
            <ShareAudioPicker {...audio} />
          ) : (
            layer && <LayerConnect {...layer} />
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800"
          >
            {t("room.live.share.cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-neutral-950 hover:bg-primary-strong"
          >
            {t("room.live.share.dialog.confirm")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
