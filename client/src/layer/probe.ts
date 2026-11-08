/**
 * The Audio Layer probe (Task 12 AL2): the Local Network
 * Access recipe's client half. An HTTPS page may reach a loopback
 * companion service, gated by the granular `loopback-network`
 * permission — Chrome 142+ and Firefox 150+ answer the query.
 * Browsers that gate without being queryable (Firefox 147–149;
 * older browsers may not gate at all) are "unsupported": connecting
 * still works and the prompt still appears where the browser has
 * one — only the denial/timeout machinery can't see its state.
 */

import {
  LAYER_DEFAULT_PORT,
  layerHealthUrl,
  parseLayerHealth,
} from "@amphi/shared/layer";

export type LayerPermission = "granted" | "prompt" | "denied" | "unsupported";

/** The LNA permission state; never throws, never blocks. */
export async function queryLayerPermission(
  permissions: Permissions | undefined = typeof navigator === "undefined"
    ? undefined
    : navigator.permissions,
): Promise<LayerPermission> {
  if (!permissions?.query) return "unsupported";

  try {
    // "loopback-network" is not in lib.dom yet — the cast through
    // unknown is the recipe, the try/catch is the feature detection.
    const status = await permissions.query({
      name: "loopback-network",
    } as unknown as PermissionDescriptor);

    if (status.state === "granted" || status.state === "denied")
      return status.state;

    return "prompt";
  } catch {
    // Unknown permission name: no LNA machinery in this browser.
    return "unsupported";
  }
}

export type LayerProbeResult =
  | { status: "ok"; daemonVersion: string; protocol: number }
  | { status: "absent" };

/** A silent port must not hang the connect UI. */
export const SILENT_PROBE_TIMEOUT_MS = 1500;

/** While a local-network-access prompt is pending, the human
 *  answers on their own clock — the probe waits them out. */
export const PENDING_PROMPT_PROBE_TIMEOUT_MS = 90_000;

/** The probe timeout for a permission state: granted is a quiet
 *  loopback request, but every other state may be holding the
 *  fetch for a prompt the user hasn't answered yet — including
 *  "unsupported" (Firefox 147–149 prompts with no query to see
 *  it by). */
export function probeTimeoutMs(permission: LayerPermission): number {
  return permission === "granted"
    ? SILENT_PROBE_TIMEOUT_MS
    : PENDING_PROMPT_PROBE_TIMEOUT_MS;
}

export type ProbeDeps = {
  port?: number;
  fetchImpl?: typeof fetch;
  /** Probe timeout; a silent port must not hang the dialog. */
  timeoutMs?: number;
};

/**
 * One health request against the daemon. Every failure mode — no
 * listener, another service on the port, CORS refusal, timeout —
 * reads the same: absent. The permission decision is made upstream
 * (queryLayerPermission), where the states are distinguishable.
 */
export async function probeLayer(
  deps: ProbeDeps = {},
): Promise<LayerProbeResult> {
  const {
    port = LAYER_DEFAULT_PORT,
    fetchImpl = fetch,
    timeoutMs = SILENT_PROBE_TIMEOUT_MS,
  } = deps;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // targetAddressSpace marks loopback intent (the LNA recipe); on
    // browsers without it the option is simply ignored.
    const init: RequestInit = { mode: "cors", signal: controller.signal };
    (init as { targetAddressSpace?: string }).targetAddressSpace = "loopback";

    const response = await fetchImpl(layerHealthUrl(port), init);
    if (!response.ok) return { status: "absent" };

    const body: unknown = await response.json();
    const health = parseLayerHealth(body);
    if (!health) return { status: "absent" };

    return {
      status: "ok",
      daemonVersion: health.version,
      protocol: health.protocol,
    };
  } catch {
    // Network error, CORS block, bad JSON, timeout — one answer.
    return { status: "absent" };
  } finally {
    clearTimeout(timer);
  }
}
