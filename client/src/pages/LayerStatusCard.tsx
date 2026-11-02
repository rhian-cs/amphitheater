/**
 * The Settings "Audio Layer" row (Task 12 AL5): visibility for the
 * loopback daemon from outside a room — is it there, will it talk to
 * this site. Deliberately a diagnostic, not a second picker: the
 * share dialog owns selection, the tray owns the origin gate.
 *
 * The single-client rule shapes the design: a test connection reads
 * the welcome and hangs up, so sitting on Settings can never hold
 * the slot a room needs.
 */

import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  createLayerConnection,
  type LayerConnectionDeps,
  type LayerConnectionState,
} from "../layer/layerBridge";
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

type CardState =
  | "checking"
  | "missing"
  | "ready"
  | "ok"
  | LayerConnectionState;

export type LayerStatusCardProps = {
  /** The health probe — tests swap it. */
  probe?: () => ReturnType<typeof probeLayer>;
  /** Creation-only (first render wins) — tests inject fakes. */
  connectionDeps?: LayerConnectionDeps;
};

export function LayerStatusCard({
  probe = () => probeLayer({}),
  connectionDeps,
}: LayerStatusCardProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<CardState>("checking");

  // One connection per card, built once; the test button drives it.
  const [connection] = useState(() => createLayerConnection(connectionDeps));

  // Probe only: health says "installed and running" without
  // touching the WS slot.
  const runProbe = useCallback((): void => {
    void (async () => {
      const health = await probe();
      setState(health.status === "ok" ? "ready" : "missing");
    })();
  }, [probe]);

  const recheck = useCallback((): void => {
    setState("checking");
    runProbe();
  }, [runProbe]);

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
    };
  }, [connection, runProbe]);

  return (
    <section className="mt-8" aria-label={t("settings.layer.heading")}>
      <h2 className="text-sm font-medium uppercase tracking-wide text-neutral-500">
        {t("settings.layer.heading")}
      </h2>

      <p className="mt-3 text-sm">{statusLine(state, t)}</p>

      <div className="mt-3 flex gap-3">
        <button
          type="button"
          className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm hover:bg-neutral-800"
          onClick={recheck}
        >
          {t("settings.layer.recheck")}
        </button>

        {(state === "ready" ||
          state === "denied" ||
          state === "busy" ||
          state === "not-allowed" ||
          state === "failed") && (
          <button
            type="button"
            className="rounded-md border border-neutral-700 px-3 py-1.5 text-sm hover:bg-neutral-800"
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
