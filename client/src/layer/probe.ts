/**
 * The Audio Layer probe (Task 12 AL2): the Chrome Local Network
 * Access recipe's client half. An HTTPS page may reach a loopback
 * companion service, gated by the granular `loopback-network`
 * permission (Chrome 142+): granted connects freely, prompt demands
 * a user gesture, denied needs site-settings remediation. Browsers
 * without the permission name (Firefox, Safari, older Chrome) are
 * "unsupported" — loopback is exempt from mixed-content blocking
 * there, so connecting still works, just without prompt machinery.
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
    timeoutMs = 1500,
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
