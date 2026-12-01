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
  /** Ask the OS to start the daemon (BL3) — the Open button. */
  onLaunch: () => void;
  /** Whether this page can offer the launch: a fine pointer. A
   *  phone has no daemon to start, so it never sees the button. */
  canLaunch: boolean;
};

export function LayerConnect({
  state,
  permission,
  onConnect,
  onDisconnect,
  onLaunch,
  canLaunch,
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
        onLaunch={onLaunch}
        canLaunch={canLaunch}
      />
    </fieldset>
  );
}

function LayerConnectBody({
  state,
  permission,
  onConnect,
  onDisconnect,
  onLaunch,
  canLaunch,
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
        <WaitingBody
          note={
            state === "probing" && permission !== "granted"
              ? t("room.live.share.layer.promptPending")
              : t("room.live.share.layer.connecting")
          }
          onDisconnect={onDisconnect}
        />
      );

    case "launching":
      // The OS prompt is out there and the daemon is starting; the
      // wait is the bridge's (up to a minute), Stop is the way out.
      return (
        <WaitingBody
          note={t("room.live.share.layer.launching")}
          onDisconnect={onDisconnect}
        />
      );

    case "absent":
      return (
        <AbsentBody
          permission={permission}
          canLaunch={canLaunch}
          onConnect={onConnect}
          onLaunch={onLaunch}
        />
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

/** A human-paced wait with a way out. */
function WaitingBody({
  note,
  onDisconnect,
}: {
  note: string;
  onDisconnect?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-2">
      <LayerNote>{note}</LayerNote>
      {onDisconnect ? (
        <LayerButton onConnect={onDisconnect}>
          {t("room.live.share.layer.cancel")}
        </LayerButton>
      ) : null}
    </div>
  );
}

/** No daemon heard. Where the page can offer it, the OS starts the
 *  daemon (BL3) — the hint covers the browser prompt and the one
 *  case the button can't fix: the daemon never having been run
 *  here, so nothing registered the scheme. Try again stays one
 *  probe away either way. A browser that prompts without being
 *  queryable (Firefox 147–149) reads a declined prompt as absent —
 *  hedge the copy so the decline isn't buried. */
function AbsentBody({
  permission,
  canLaunch,
  onConnect,
  onLaunch,
}: {
  permission: LayerPermission | "unknown";
  canLaunch: boolean;
  onConnect: () => void;
  onLaunch: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-2">
      <LayerNote>{t("room.live.share.layer.absent")}</LayerNote>
      {canLaunch ? (
        <>
          <LayerButton onConnect={onLaunch}>
            {t("room.live.share.layer.open")}
          </LayerButton>
          <LayerNote>{t("room.live.share.layer.openHint")}</LayerNote>
        </>
      ) : null}
      {permission === "unsupported" ? (
        <LayerNote>{t("room.live.share.layer.absentPromptHint")}</LayerNote>
      ) : null}
      <LayerButton onConnect={onConnect}>
        {t("room.live.share.layer.retry")}
      </LayerButton>
    </div>
  );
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
