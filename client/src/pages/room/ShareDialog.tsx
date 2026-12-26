import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from "react";
import { useTranslation } from "react-i18next";
import type { ShareProfileId } from "../../media/shareProfile";
import { useCameraPreview } from "../../media/useCameraPreview";
import { ProfileSelect } from "./ProfileSelect";
import { LayerConnect, type LayerConnectProps } from "./LayerConnect";
import {
  ShareAudioPicker,
  type ShareAudioPickerProps,
} from "./ShareAudioPicker";
import { WebcamPanel } from "./WebcamPanel";

/** What a confirmed dialog hands back (WC3): the screen picker runs
 *  inside the confirm click, or the camera stream the dialog already
 *  holds — the SAME one the preview showed, handed over unstopped. */
export type ShareIntent =
  { source: "screen" } | { source: "camera"; stream: MediaStream };

type Tab = "screen" | "camera";

const TABS: readonly Tab[] = ["screen", "camera"];

const TAB_CLASS =
  "-mb-px whitespace-nowrap border-b-2 px-3 pb-2 text-sm font-medium transition";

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
 * Two tabs decide WHAT is shared (WC3): "Share your screen" (the
 * default, on every open — the old content, unchanged) and "Share
 * webcam" (a live preview, Start sharing once it is in). ARIA tabs
 * with MANUAL activation: ←/→ move focus between the tabs and Enter/
 * Space (the native button's click) activates — an arrow key never
 * turns a camera on, because activating the webcam tab does: the
 * request runs synchronously inside that click (never from an
 * effect — the gesture must be live, and StrictMode double-runs
 * effects). The camera is on exactly while its tab shows: leaving
 * the tab, Cancel, Escape, the backdrop and the page's end all
 * release it; confirming TAKES the stream — the pipeline owns it from
 * then on, and this dialog's unmount leaves the tracks alone (ROOM6's
 * "track ended" lesson). Opening the dialog never asks for the
 * camera: a permission refusal is the TAB's state, never the
 * header's red line.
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
  onConfirm: (intent: ShareIntent) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  // The default is the screen, on every open — after a failed share
  // start too (Try again on the header reopens here; D8, unruled).
  const [tab, setTab] = useState<Tab>("screen");
  const camera = useCameraPreview();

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

  // One line of policy: the camera is on exactly while its tab shows.
  // Runs inside the tab's click, so getUserMedia sees a live gesture.
  const activate = (next: Tab): void => {
    if (next === tab) return;

    if (next === "camera") camera.request();
    else camera.release();

    setTab(next);
  };

  // Manual activation: the arrows only MOVE focus. Enter and Space
  // need no handler — on a native button they fire click, which is
  // the activation above.
  const tabButtons = useRef<Record<Tab, HTMLButtonElement | null>>({
    screen: null,
    camera: null,
  });

  const onTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    current: Tab,
  ): void => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;

    event.preventDefault();

    const step = event.key === "ArrowRight" ? 1 : -1;
    const next =
      TABS[(TABS.indexOf(current) + step + TABS.length) % TABS.length];

    tabButtons.current[next]?.focus();
  };

  const confirm = (): void => {
    if (tab === "camera") {
      // Ownership moves: the pipeline's from here, so the unmount
      // that follows this close must not end these tracks.
      const stream = camera.take();

      // Not ready (the Start button is disabled then — a stale click,
      // or the track ended between render and here): nothing to hand.
      if (!stream) return;

      onConfirm({ source: "camera", stream });
      return;
    }

    onConfirm({ source: "screen" });
  };

  // Every quiet exit releases here and NOW, not only when the parent
  // gets around to unmounting — the unmount cleanup stays as the
  // backstop (and covers the page's end).
  const cancel = (): void => {
    camera.release();
    onCancel();
  };

  const tabButton = (which: Tab): ReactElement => {
    const selected = tab === which;

    return (
      <button
        key={which}
        ref={(element) => {
          tabButtons.current[which] = element;
        }}
        type="button"
        role="tab"
        id={`${id}-tab-${which}`}
        aria-selected={selected}
        aria-controls={`${id}-panel`}
        tabIndex={selected ? 0 : -1}
        onClick={() => activate(which)}
        onKeyDown={(event) => onTabKeyDown(event, which)}
        className={`${TAB_CLASS} ${
          selected
            ? "border-primary text-primary-strong"
            : "border-transparent text-neutral-400 hover:text-neutral-200"
        }`}
      >
        {t(
          which === "screen"
            ? "room.live.share.dialog.tabScreen"
            : "room.live.share.dialog.tabCamera",
        )}
      </button>
    );
  };

  const cameraReady = camera.status === "ready";

  return (
    <dialog
      ref={ref}
      aria-label={t("room.live.share.dialog.title")}
      // Escape arrives as "cancel": swallow the native close so every
      // dismissal funnels through the parent's state — and through the
      // unmount, which releases the camera.
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      // A click on the backdrop lands on the dialog ELEMENT itself
      // (the ::backdrop pseudo never receives events), so target ===
      // currentTarget means "outside the panel" — close. Content
      // clicks carry deeper targets; the panel visuals live on an
      // inner div so no padding zone of the panel masquerades as
      // backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) cancel();
      }}
      className="m-auto w-[min(28rem,90vw)] bg-transparent backdrop:bg-black/60"
    >
      <div className="rounded-lg border border-neutral-800 bg-neutral-900 p-5 text-left">
        <h2 className="text-base font-semibold text-neutral-100">
          {t("room.live.share.dialog.title")}
        </h2>

        <div
          role="tablist"
          aria-label={t("room.live.share.dialog.tabsLabel")}
          className="mt-4 flex gap-1 border-b border-neutral-800"
        >
          {tabButton("screen")}
          {tabButton("camera")}
        </div>

        {/* Only the active panel is mounted (the chat shells' rule):
            leaving the webcam tab unmounts its preview, and the
            holder has already released the stream by then. */}
        <div
          role="tabpanel"
          id={`${id}-panel`}
          aria-labelledby={`${id}-tab-${tab}`}
          className="mt-4"
        >
          {tab === "screen" ? (
            <div className="flex flex-col gap-4">
              <ProfileSelect profileId={profileId} onChange={onProfileChange} />

              {audio && audio.apps !== null ? (
                <ShareAudioPicker {...audio} />
              ) : (
                layer && <LayerConnect {...layer} />
              )}
            </div>
          ) : (
            <WebcamPanel
              status={camera.status}
              stream={camera.stream}
              onRetry={camera.request}
            />
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={cancel}
            className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800"
          >
            {t("room.live.share.cancel")}
          </button>
          <button
            type="button"
            onClick={confirm}
            // Webcam: only once the preview is live. Screen: always.
            disabled={tab === "camera" && !cameraReady}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-neutral-950 hover:bg-primary-strong disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("room.live.share.dialog.confirm")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
