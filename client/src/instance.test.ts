// @vitest-environment jsdom
/**
 * Pins the same-origin plumbing (DR3): apiFetch is a byte-identical
 * passthrough (exact arity — no caller should suddenly see an init),
 * and wsUrlFor mirrors the page's scheme and host.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, wsUrlFor } from "./instance";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch (same-origin passthrough)", () => {
  it("passes input and init through untouched", async () => {
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/api/rooms", { method: "POST" });

    // Byte-identical: no base, no headers added.
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/rooms", {
      method: "POST",
    });
  });

  it("calls with one arg when no init was given (exact arity)", async () => {
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/api/health");

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/health");
  });

  it("hands a Request object straight to fetch", async () => {
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    // Request requires an absolute URL (undici); apiFetch must not
    // care — it hands the object through untouched either way.
    const request = new Request("http://localhost:3000/api/health");

    await apiFetch(request);

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(request);
  });
});

describe("wsUrlFor", () => {
  it("mirrors the page origin", () => {
    // jsdom default location: http://localhost:3000/
    expect(wsUrlFor("/api/rooms/abc/ws")).toBe(
      "ws://localhost:3000/api/rooms/abc/ws",
    );
  });

  it("upgrades to wss on an https page", () => {
    const original = window.location;

    Object.defineProperty(window, "location", {
      value: { protocol: "https:", host: "amphi.example:5555" },
      writable: true,
      configurable: true,
    });

    try {
      expect(wsUrlFor("/api/rooms/abc/ws")).toBe(
        "wss://amphi.example:5555/api/rooms/abc/ws",
      );
    } finally {
      Object.defineProperty(window, "location", {
        value: original,
        writable: true,
        configurable: true,
      });
    }
  });
});
