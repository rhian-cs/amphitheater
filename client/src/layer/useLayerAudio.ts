/**
 * Room wiring for the Audio Layer (Task 12 AL2): one connection per
 * room mount, with the connect policy from the Chrome LNA recipe —
 * auto-connect only when the browser has already granted loopback
 * AND this browser has connected here before (remembered intent);
 * otherwise the share dialog's Connect button is the user gesture
 * that triggers the permission prompt. A first visit never pops
 * anything unbidden.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppAudioBridge } from "@amphi/shared/desktop";
import type { StorageDeclaration } from "../storage";
import { useStoredValue } from "../useStoredValue";
import {
  createLayerConnection,
  type LayerConnectionDeps,
  type LayerConnectionState,
} from "./layerBridge";
import type { LayerPermission } from "./probe";
export type StoredLayerMemory = {
  /** Has this browser ever connected a layer here? */
  connected: boolean;
};

/** The remembered-intent flag, on the versioned storage layer. */
export const layerMemoryStorage: StorageDeclaration<StoredLayerMemory> = {
  key: "amphi.layer",
  entry: {
    version: 1,
    fallback: { connected: false },
  },
};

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
  const [memory, setMemory] = useStoredValue(layerMemoryStorage);

  // One connection per mount over the creation-only deps (first
  // render wins — useState's lazy initializer, no refs at render).
  const [connection] = useState(() => createLayerConnection(deps));

  // Read-once: connecting below must not re-run when the memory
  // flips (that would close the connection it celebrates).
  const rememberedRef = useRef(memory.connected);

  useEffect(() => {
    let cancelled = false;

    const offState = connection.onState((next) => {
      setState(next);
      // The connection nulls its bridge before every non-connected
      // transition — mirror it as state, never a render-time ref read.
      setBridge(next === "connected" ? connection.bridge : null);
      if (next === "connected" && !rememberedRef.current) {
        rememberedRef.current = true;
        setMemory({ connected: true });
      }
    });

    void (async () => {
      // One permission source for policy and flow alike.
      const permissionState = await connection.permission();

      if (cancelled) return;

      setPermission(permissionState);
      // Auto-connect needs BOTH granted-or-exempt loopback AND
      // remembered intent — "prompt" must never fire from page load.
      if (
        rememberedRef.current &&
        (permissionState === "granted" || permissionState === "unsupported")
      ) {
        void connection.connect();
      }
    })();

    return () => {
      cancelled = true;
      offState();
      connection.close();
    };
  }, [connection, setMemory]);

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
