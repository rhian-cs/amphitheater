/**
 * Room wiring for the Audio Layer (Task 12 AL2): one connection per
 * room mount. Connecting lives in the share flow alone, never a
 * room visit: the pre-share dialog auto-connects a granted
 * permission — nothing left to prompt — and hands every other
 * state the Connect button as its gesture (Retry is the same
 * click). A room visit never touches the daemon's single client
 * slot, so tabs can't race for it: the mount effect only reads the
 * permission (the dialog's copy), and unmount closes any session
 * the flow did open.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import type { AppAudioBridge } from "@amphi/shared/appaudio";
import {
  createLayerConnection,
  type LayerConnectionDeps,
  type LayerConnectionState,
} from "./layerBridge";
import { canLaunchFromPage } from "./launch";
import type { LayerPermission } from "./probe";

export function useLayerAudio(deps: LayerConnectionDeps = {}): {
  /** The daemon as a bridge, once welcomed; else null. */
  bridge: AppAudioBridge | null;
  state: LayerConnectionState;
  permission: LayerPermission | "unknown";
  /** The user-gesture entry point (the dialog's Connect button). */
  connect: () => void;
  /** The in-flight connect's exit: back to idle, silently. */
  disconnect: () => void;
  /** Ask the OS to start the daemon (BL3) — the Open button. */
  launch: () => void;
  /** Whether this page can offer the launch (a fine pointer). */
  canLaunch: boolean;
} {
  const [state, setState] = useState<LayerConnectionState>("idle");
  const [bridge, setBridge] = useState<AppAudioBridge | null>(null);
  const [permission, setPermission] = useState<LayerPermission | "unknown">(
    "unknown",
  );

  // One connection per mount over the creation-only deps (first
  // render wins — useState's lazy initializer, no refs at render).
  const [connection] = useState(() => createLayerConnection(deps));

  useEffect(() => {
    let cancelled = false;

    const offState = connection.onState((next) => {
      setState(next);
      // The connection nulls its bridge before every non-connected
      // transition — mirror it as state, never a render-time ref read.
      setBridge(next === "connected" ? connection.bridge : null);
    });

    // Read-only on mount: the permission shapes the dialog's copy
    // (and gates its auto-connect). Connecting is the share flow's,
    // never the page load's — no socket from a room visit.
    void (async () => {
      const permissionState = await connection.permission();

      if (!cancelled) setPermission(permissionState);
    })();

    return () => {
      cancelled = true;
      offState();
      // Leaving the room frees the single client slot for any tab
      // that actually wants it.
      connection.close();
    };
  }, [connection]);

  const connect = useCallback((): void => {
    void connection.connect();
  }, [connection]);

  // The in-flight connect's exit: silent teardown, back to idle.
  const disconnect = useCallback((): void => {
    connection.close();
  }, [connection]);

  // The OS hand-off is the bridge's (it navigates synchronously,
  // inside the click's gesture); a no-op outside absent.
  const launch = useCallback((): void => {
    void connection.launch();
  }, [connection]);

  // A property of the device, not of the render — read once.
  const canLaunch = useMemo(() => canLaunchFromPage(), []);

  return {
    bridge,
    state,
    permission,
    connect,
    disconnect,
    launch,
    canLaunch,
  };
}
