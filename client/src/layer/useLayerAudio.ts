/**
 * Room wiring for the Audio Layer (Task 12 AL2): one connection per
 * room mount. Connecting is click-only — the share flow owns the
 * gesture (the pre-share dialog's open kicks an idle layer; its
 * Connect/Retry buttons are the same). A room visit never touches
 * the daemon's single client slot, so tabs can't race for it: the
 * mount effect only reads the permission (the dialog's copy), and
 * unmount closes any session the flow did open.
 */

import { useCallback, useEffect, useState } from "react";
import type { AppAudioBridge } from "@amphi/shared/desktop";
import {
  createLayerConnection,
  type LayerConnectionDeps,
  type LayerConnectionState,
} from "./layerBridge";
import type { LayerPermission } from "./probe";

export function useLayerAudio(deps: LayerConnectionDeps = {}): {
  /** The daemon as a bridge, once welcomed; else null. */
  bridge: AppAudioBridge | null;
  state: LayerConnectionState;
  permission: LayerPermission | "unknown";
  /** The user-gesture entry point (the dialog's Connect button). */
  connect: () => void;
  /** The pairing window's exit: back to idle, silently. */
  disconnect: () => void;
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

    // Read-only on mount: the permission shapes the dialog's copy.
    // Connecting is never automatic — no socket from a page load.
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

  // The pairing window's exit: silent teardown, back to idle (the
  // daemon-side dialog may still be open — answering Deny settles it).
  const disconnect = useCallback((): void => {
    connection.close();
  }, [connection]);

  return {
    bridge,
    state,
    permission,
    connect,
    disconnect,
  };
}
