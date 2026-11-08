import { useTranslation } from "react-i18next";
import type { LayerConnectionState } from "../../layer/layerBridge";
import type { LayerPermission } from "../../layer/probe";

/**
 * The Audio Layer's corner of the pre-share dialog (Task 12 AL2):
 * shown exactly when no audio-capable bridge is connected — i.e. a
 * browser whose tray daemon isn't talking yet. A granted
 * local-network permission connects from the dialog's open
 * (prompt-free by definition — no button for returning users);
 * for everyone else the Connect button is the gesture — the
 * dialog's open never fires the LNA prompt. Once the daemon
 * welcomes, the app-audio picker replaces this section in place.
 * Every dead end says what happened and what to do — degrade,
 * never block (no layer here is today's browser behavior, not an
 * error).
 */
export type LayerConnectProps = {
  state: LayerConnectionState;
  permission: LayerPermission | "unknown";
  onConnect: () => void;
  /** The pairing window's exit (only meaningful while connecting). */
  onDisconnect?: () => void;
};

export function LayerConnect({
  state,
  permission,
  onConnect,
  onDisconnect,
}: LayerConnectProps) {
  const { t } = useTranslation();

  return (
    <fieldset className="flex w-full flex-col gap-2.5 text-sm text-neutral-300">
      <legend className="mb-1.5 text-xs font-medium uppercase tracking-wide text-neutral-500">
        {t("room.live.share.audio.legend")}
      </legend>
      <LayerConnectBody
        state={state}
        permission={permission}
        onConnect={onConnect}
        onDisconnect={onDisconnect}
      />
    </fieldset>
  );
}

function LayerConnectBody({
  state,
  permission,
  onConnect,
  onDisconnect,
}: LayerConnectProps) {
  const { t } = useTranslation();

  // Permission denied up front (idle, nothing tried yet): the fix
  // is site settings — the retry re-asks once it's changed.
  if (state === "idle" && permission === "denied") {
    return <DeniedBody onConnect={onConnect} />;
  }

  switch (state) {
    case "probing":
    case "connecting":
      // Probing is where the local-network-access prompt lives:
      // unless the permission is already granted, the copy tells
      // the user to answer it — and the button is the way out of
      // the human-paced wait (the probe waits the prompt out).
      return (
        <div className="flex flex-col gap-2">
          <LayerNote>
            {state === "probing" && permission !== "granted"
              ? t("room.live.share.layer.promptPending")
              : t("room.live.share.layer.connecting")}
          </LayerNote>
          {onDisconnect ? (
            <LayerButton onConnect={onDisconnect}>
              {t("room.live.share.layer.cancel")}
            </LayerButton>
          ) : null}
        </div>
      );

    case "absent":
      // No daemon heard — but "started it just now" is one click
      // away from a fresh probe (click-only connecting means no
      // page-load re-probe anymore). A browser that prompts without
      // being queryable (Firefox 147–149) reads a declined prompt
      // as absent — hedge the copy so the decline isn't buried.
      return (
        <div className="flex flex-col gap-2">
          <LayerNote>{t("room.live.share.layer.absent")}</LayerNote>
          {permission === "unsupported" ? (
            <LayerNote>{t("room.live.share.layer.absentPromptHint")}</LayerNote>
          ) : null}
          <LayerButton onConnect={onConnect}>
            {t("room.live.share.layer.retry")}
          </LayerButton>
        </div>
      );

    case "denied":
      return <DeniedBody onConnect={onConnect} />;

    case "busy":
      // The single-client refusal: another tab holds the daemon's
      // one slot. Name it, and offer the way out — retry once that
      // tab has let go (it closing, or leaving its room).
      return (
        <div className="flex flex-col gap-2">
          <LayerNote>{t("room.live.share.layer.busy")}</LayerNote>
          <LayerButton onConnect={onConnect}>
            {t("room.live.share.layer.retry")}
          </LayerButton>
        </div>
      );

    case "not-allowed":
      // The origin gate: pairing is the tray's Add site…, always the
      // human's call — never a prompt from the network. Retry after
      // adding reads the fresh allowlist.
      return (
        <div className="flex flex-col gap-2">
          <LayerNote>{t("room.live.share.layer.notAllowed")}</LayerNote>
          <LayerButton onConnect={onConnect}>
            {t("room.live.share.layer.retry")}
          </LayerButton>
        </div>
      );

    case "daemon-outdated":
      return <LayerNote>{t("room.live.share.layer.daemonOld")}</LayerNote>;

    case "client-outdated":
      return <LayerNote>{t("room.live.share.layer.clientOld")}</LayerNote>;

    case "failed":
      return (
        <div className="flex flex-col gap-2">
          <LayerNote>{t("room.live.share.layer.failed")}</LayerNote>
          <LayerButton onConnect={onConnect}>
            {t("room.live.share.layer.retry")}
          </LayerButton>
        </div>
      );

    case "connected":
      // The picker owns the section by now; defensive only.
      return null;

    case "idle":
    default:
      // Idle covers "not tried" and "permission unknown" — the
      // gesture is always legal, and it's what the LNA prompt needs.
      return (
        <LayerButton onConnect={onConnect}>
          {t("room.live.share.layer.connect")}
        </LayerButton>
      );
  }
}

function LayerNote({ children }: { children: React.ReactNode }) {
  return <p className="text-neutral-400">{children}</p>;
}

/** The permission-denied dead end: the fix is in site settings —
 *  the retry re-asks the permission once it's changed. */
function DeniedBody({ onConnect }: { onConnect: () => void }) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-2">
      <LayerNote>{t("room.live.share.layer.denied")}</LayerNote>
      <LayerButton onConnect={onConnect}>
        {t("room.live.share.layer.retry")}
      </LayerButton>
    </div>
  );
}

function LayerButton({
  onConnect,
  children,
}: {
  onConnect: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onConnect}
      className="w-fit rounded-md border border-neutral-700 px-3 py-1.5 text-sm text-neutral-300 hover:bg-neutral-800"
    >
      {children}
    </button>
  );
}
