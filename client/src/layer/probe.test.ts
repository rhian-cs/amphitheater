import { describe, expect, it } from "vitest";
import { LAYER_DAEMON_NAME } from "@amphi/shared/layer";
import {
  PENDING_PROMPT_PROBE_TIMEOUT_MS,
  SILENT_PROBE_TIMEOUT_MS,
  probeLayer,
  probeTimeoutMs,
  queryLayerPermission,
} from "./probe";

function healthResponse(
  body: unknown = { name: LAYER_DAEMON_NAME, version: "0.1.0", protocol: 1 },
  ok = true,
): Response {
  return {
    ok,
    json: async () => body,
  } as unknown as Response;
}

describe("queryLayerPermission", () => {
  it("reads granted/prompt/denied off the permissions api", async () => {
    for (const state of ["granted", "prompt", "denied"] as const) {
      const permissions = {
        query: async () => ({ state }),
      } as unknown as Permissions;

      await expect(queryLayerPermission(permissions)).resolves.toBe(state);
    }
  });

  it("falls back to unsupported without the api or on unknown names", async () => {
    await expect(queryLayerPermission(undefined)).resolves.toBe("unsupported");

    const throwing = {
      query: async () => {
        throw new TypeError("unknown permission");
      },
    } as unknown as Permissions;

    await expect(queryLayerPermission(throwing)).resolves.toBe("unsupported");
  });
});

describe("probeLayer", () => {
  it("reads the daemon off a healthy response", async () => {
    await expect(
      probeLayer({ fetchImpl: async () => healthResponse() }),
    ).resolves.toEqual({
      status: "ok",
      daemonVersion: "0.1.0",
      protocol: 1,
    });
  });

  it("treats every failure as absent", async () => {
    // Not our daemon.
    await expect(
      probeLayer({
        fetchImpl: async () =>
          healthResponse({ name: "someone-else", version: "1", protocol: 1 }),
      }),
    ).resolves.toEqual({ status: "absent" });

    // HTTP error, network error, junk body.
    await expect(
      probeLayer({ fetchImpl: async () => healthResponse(null, false) }),
    ).resolves.toEqual({ status: "absent" });

    const offline = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(probeLayer({ fetchImpl: offline })).resolves.toEqual({
      status: "absent",
    });

    await expect(
      probeLayer({
        fetchImpl: async () =>
          ({
            ok: true,
            json: async () => {
              throw new SyntaxError("unexpected token");
            },
          }) as unknown as Response,
      }),
    ).resolves.toEqual({ status: "absent" });
  });

  it("aborts a silent port within the timeout", async () => {
    const never = ((_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      })) as unknown as typeof fetch;

    await expect(
      probeLayer({ fetchImpl: never, timeoutMs: 10 }),
    ).resolves.toEqual({ status: "absent" });
  });

  it("sizes the timeout by permission — a pending prompt outlives a human's read", () => {
    // Granted (or denied, which never probes): a quiet loopback
    // request that must not hang the UI.
    expect(probeTimeoutMs("granted")).toBe(SILENT_PROBE_TIMEOUT_MS);

    // Everything else may be holding the fetch for an unanswered
    // prompt — the wait is human-paced, not port-paced. That
    // includes "unsupported": Firefox 147–149 gates loopback with
    // a prompt their Permissions API can't see.
    expect(probeTimeoutMs("prompt")).toBe(PENDING_PROMPT_PROBE_TIMEOUT_MS);
    expect(probeTimeoutMs("unsupported")).toBe(PENDING_PROMPT_PROBE_TIMEOUT_MS);
    expect(PENDING_PROMPT_PROBE_TIMEOUT_MS).toBeGreaterThan(
      SILENT_PROBE_TIMEOUT_MS,
    );
  });
});
