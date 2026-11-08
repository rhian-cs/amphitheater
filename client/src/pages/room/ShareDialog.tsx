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
 * App audio comes from the Audio Layer — the only bridge a
 * browser has. Its section stays prompt-free by construction: a
 * granted local-network permission connects from the dialog's
 * open (nothing left to prompt — returning users never see a
 * button), every other state waits for the Connect click, and the
 * prompt belongs to that click, never to the dialog's open
 * (people who don't want the layer never meet a permission
 * dialog).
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

  // A granted permission can't prompt — the connect is silent, so
  // it rides the dialog's open and returning users skip the button
  // entirely. Every other permission may hold a prompt behind it,
  // and that prompt stays behind the Connect click. Kick once per
  // open — Stop connecting lands back in idle, and a re-render
  // must not undo the stop.
  const kickedRef = useRef(false);

  useEffect(() => {
    if (
      layer &&
      !kickedRef.current &&
      layer.state === "idle" &&
      layer.permission === "granted"
    ) {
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
