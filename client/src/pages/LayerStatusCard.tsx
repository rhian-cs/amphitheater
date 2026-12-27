/**
 * The Settings "Audio Layer" row (Task 12 AL5): visibility for the
 * loopback daemon from outside a room — is it there, will it talk to
 * this site. Deliberately a diagnostic, not a second picker: the
 * share dialog owns selection, the tray owns the origin gate.
 *
 * The single-client rule shapes the design: a test connection reads
 * the welcome and hangs up, so sitting on Settings can never hold
 * the slot a room needs.
 *
 * Since BL4 the card can also START the daemon: when nothing answers
 * and the page has a fine pointer, Open Amphitheater Audio Layer hands
 * amphitheater://audio-layer to the OS (the daemon registered itself
 * for it, BL2) and the card waits for the answer. Check again ends
 * the wait at any point and looks afresh; so does leaving the page.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { LAYER_LAUNCH_URL } from "@amphi/shared/layer";
import {
  createLayerConnection,
  type LayerConnectionDeps,
  type LayerConnectionState,
} from "../layer/layerBridge";
import { canLaunchFromPage, waitForLayer } from "../layer/launch";
import { probeLayer } from "../layer/probe";

/** Connection states the card reports as-is. */
const REPORTED: readonly LayerConnectionState[] = [
  "connecting",
  "denied",
  "busy",
  "not-allowed",
  "daemon-outdated",
  "client-outdated",
  "failed",
];

const BUTTON_CLASS =
  "rounded-md border border-neutral-700 px-3 py-1.5 text-sm hover:bg-neutral-800";

type CardState =
  "checking" | "missing" | "opening" | "ready" | "ok" | LayerConnectionState;

export type LayerStatusCardProps = {
  /** The health probe — tests swap it. */
  probe?: () => ReturnType<typeof probeLayer>;
  /** Creation-only (first render wins) — tests inject fakes. */
  connectionDeps?: LayerConnectionDeps;
  /** The OS hand-off. The default navigates — tests inject a spy. */
  openUrl?: (url: string) => void;
  /** Whether to offer the launch; a coarse-pointer page never does. */
  canLaunch?: boolean;
};

export function LayerStatusCard({
  probe = () => probeLayer({}),
  connectionDeps,
  openUrl = (url) => location.assign(url),
  canLaunch = canLaunchFromPage(),
}: LayerStatusCardProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<CardState>("checking");

  // One connection per card, built once; the test button drives it.
  const [connection] = useState(() => createLayerConnection(connectionDeps));

  // The launch wait in flight, if any — Check again or unmount ends it.
  const launchWait = useRef<AbortController | null>(null);

  // The probe in flight, if any — the same: Check again retires the one
  // before it (a slow answer never overwrites a fresh one), and unmount
  // retires the last (a probe outliving its page must not set state on
  // an environment that is gone — the SettingsPage teardown race).
  const probeWait = useRef<AbortController | null>(null);

  const endLaunchWait = useCallback((): void => {
    launchWait.current?.abort();
    launchWait.current = null;
  }, []);

  // Probe only: health says "installed and running" without
  // touching the WS slot.
  const runProbe = useCallback((): void => {
    probeWait.current?.abort();
    const controller = new AbortController();
    probeWait.current = controller;
    void (async () => {
      const health = await probe();
      // Aborted: Check again or unmount owns the state now.
      if (controller.signal.aborted) return;
      setState(health.status === "ok" ? "ready" : "missing");
    })();
  }, [probe]);

  const recheck = useCallback((): void => {
    // A launch wait in flight ends here: the user asked for a fresh
    // look, not a longer wait.
    endLaunchWait();
    setState("checking");
    runProbe();
  }, [endLaunchWait, runProbe]);

  const open = useCallback((): void => {
    // The navigation is the first statement, before any await — the
    // browser's prompt needs the click's gesture still live. It is
    // never repeated on its own: a spent budget reads missing and the
    // user decides again.
    openUrl(LAYER_LAUNCH_URL);
    setState("opening");

    const controller = new AbortController();
    launchWait.current = controller;
    void (async () => {
      try {
        const health = await waitForLayer(probe, {
          signal: controller.signal,
        });
        // Aborted: Check again or unmount owns the state now.
        if (controller.signal.aborted) return;
        setState(health.status === "ok" ? "ready" : "missing");
      } catch {
        // The abort is the wait's only rejection (a throwing probe
        // reads absent inside waitForLayer).
      } finally {
        if (launchWait.current === controller) launchWait.current = null;
      }
    })();
  }, [openUrl, probe]);

  useEffect(() => {
    // Initial state is already "checking" — no synchronous set here.
    runProbe();

    // REPORTED states arrive only from the test's connect().
    const off = connection.onState((next) => {
      if (next === "connected") {
        // Welcome read: the answer is "yes, and it talks to us".
        // Hang up immediately — the room may need the slot.
        connection.close();
        setState("ok");
        return;
      }

      if (REPORTED.includes(next)) setState(next);
    });

    return () => {
      off();
      connection.close();
      endLaunchWait();
      probeWait.current?.abort();
    };
  }, [connection, runProbe, endLaunchWait]);

  return (
    <section className="mt-8" aria-label={t("settings.layer.heading")}>
      <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
        {t("settings.layer.heading")}
      </h2>

      <p className="mt-3 text-sm">{statusLine(state, t)}</p>

      <div className="mt-3 flex gap-3">
        {state === "missing" && canLaunch && (
          <button type="button" className={BUTTON_CLASS} onClick={open}>
            {t("settings.layer.open")}
          </button>
        )}

        <button type="button" className={BUTTON_CLASS} onClick={recheck}>
          {t("settings.layer.recheck")}
        </button>

        {(state === "ready" ||
          state === "denied" ||
          state === "busy" ||
          state === "not-allowed" ||
          state === "failed") && (
          <button
            type="button"
            className={BUTTON_CLASS}
            onClick={() => void connection.connect()}
          >
            {t("settings.layer.test")}
          </button>
        )}
      </div>
    </section>
  );
}

function statusLine(state: CardState, t: TFunction): string {
  switch (state) {
    case "checking":
      return t("settings.layer.checking");
    case "missing":
      return t("settings.layer.missing");
    case "opening":
      return t("settings.layer.opening");
    case "ready":
      return t("settings.layer.ready");
    case "connecting":
      return t("settings.layer.connecting");
    case "denied":
      return t("settings.layer.denied");
    case "failed":
      return t("settings.layer.failed");
    case "busy":
      return t("settings.layer.busy");
    case "not-allowed":
      return t("settings.layer.notAllowed");
    case "daemon-outdated":
      return t("room.live.share.layer.daemonOld");
    case "client-outdated":
      return t("room.live.share.layer.clientOld");
    case "ok":
      return t("settings.layer.ok");
    default:
      // The layer states that predate the card (idle/probing/…) are
      // never displayed — recheck or the test replaces them.
      return t("settings.layer.checking");
  }
}
