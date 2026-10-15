// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiFetch,
  probeInstance,
  clearAuthToken,
  clearInstance,
  currentInstanceOrigin,
  forgetInstance,
  isInsecureInstanceOrigin,
  listInstances,
  normalizeInstanceUrl,
  readAuthToken,
  rememberInstance,
  setInstance,
  storeAuthToken,
  wsUrlFor,
} from "./instance";
import type { DesktopBridge as Bridge } from "@amphi/shared/desktop";
import { fakeDesktopBridge } from "./testing/fakeDesktopBridge";

// Fresh per test: the fake's token vault is stateful (it stands in
// for the shell's on-disk one), so tests must not inherit tokens.
let DESKTOP: Bridge;

beforeEach(() => {
  DESKTOP = fakeDesktopBridge();
});

function asDesktop(on: boolean): void {
  if (on) {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
  } else {
    delete (window as { amphiDesktop?: Bridge }).amphiDesktop;
  }
}

afterEach(() => {
  asDesktop(false);
  clearInstance();
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("normalizeInstanceUrl", () => {
  it("keeps the origin and drops everything else", () => {
    expect(normalizeInstanceUrl("https://amphi.example")).toBe(
      "https://amphi.example",
    );
    expect(normalizeInstanceUrl("https://amphi.example/rooms/abc?x=1")).toBe(
      "https://amphi.example",
    );
    expect(normalizeInstanceUrl("http://localhost:3000/")).toBe(
      "http://localhost:3000",
    );
    // The D3 story: a pasted room URL — the exact string the room
    // Copy button produces — normalizes down to its origin.
    expect(
      normalizeInstanceUrl("https://amphi.example:5555/r/10e6a10755beb5a3"),
    ).toBe("https://amphi.example:5555");
  });

  it("rejects scheme-less, wrong-scheme, and garbage input", () => {
    expect(normalizeInstanceUrl("amphi.example")).toBeNull();
    expect(normalizeInstanceUrl("app://shell")).toBeNull();
    expect(normalizeInstanceUrl("ftp://amphi.example")).toBeNull();
    expect(normalizeInstanceUrl("not a url")).toBeNull();
    expect(normalizeInstanceUrl("")).toBeNull();
  });
});

describe("currentInstanceOrigin", () => {
  it("is same-origin in browsers, even if a value somehow sits in storage", () => {
    localStorage.setItem("amphi.instance", '"https://amphi.example"');

    expect(currentInstanceOrigin()).toBe("");
  });

  it("is the stored origin in the desktop shell", () => {
    asDesktop(true);
    expect(setInstance("https://amphi.example/whatever")).toBe(true);

    expect(currentInstanceOrigin()).toBe("https://amphi.example");
  });

  it("is empty in the desktop shell before a choice (and on stored garbage)", () => {
    asDesktop(true);

    expect(currentInstanceOrigin()).toBe("");
    expect(setInstance("junk")).toBe(false);

    localStorage.setItem("amphi.instance", JSON.stringify({ v: 1, value: 42 }));
    expect(currentInstanceOrigin()).toBe("");
  });
});

describe("setInstance", () => {
  it("writes a v1 envelope holding the normalized origin", () => {
    asDesktop(true);

    setInstance("https://amphi.example:8443/path");

    expect(localStorage.getItem("amphi.instance")).toBe(
      JSON.stringify({ v: 1, value: "https://amphi.example:8443" }),
    );
  });
});

describe("auth tokens (the bridge vault, audit L1)", () => {
  it("round-trips per instance", async () => {
    asDesktop(true);
    await storeAuthToken("https://amphi.example", "tok-1");

    expect(await readAuthToken("https://amphi.example")).toBe("tok-1");
    expect(await readAuthToken("https://other.example")).toBe("");

    await clearAuthToken("https://amphi.example");

    expect(await readAuthToken("https://amphi.example")).toBe("");
  });

  it("reads empty in a browser and never stores", async () => {
    await storeAuthToken("https://amphi.example", "never-written");

    expect(await readAuthToken("https://amphi.example")).toBe("");
    expect(localStorage.length).toBe(0);
  });

  it("migrates legacy localStorage tokens into the vault on first read", async () => {
    asDesktop(true);

    // The pre-L1 world wrote envelopes straight to localStorage.
    localStorage.setItem(
      "amphi.authToken.https://amphi.example",
      JSON.stringify({ v: 1, value: "legacy-token" }),
    );

    expect(await readAuthToken("https://amphi.example")).toBe("legacy-token");

    // The plaintext dies the moment the vault has it, and later
    // reads come from the vault alone.
    expect(
      localStorage.getItem("amphi.authToken.https://amphi.example"),
    ).toBeNull();
    expect(await readAuthToken("https://amphi.example")).toBe("legacy-token");
  });

  it("leaves legacy envelopes untouched in a browser", async () => {
    localStorage.setItem(
      "amphi.authToken.https://amphi.example",
      JSON.stringify({ v: 1, value: "legacy-token" }),
    );

    expect(await readAuthToken("https://amphi.example")).toBe("");
    expect(
      localStorage.getItem("amphi.authToken.https://amphi.example"),
    ).not.toBeNull();
  });
});

describe("isInsecureInstanceOrigin (audit L2)", () => {
  it("flags plain http off loopback", () => {
    expect(isInsecureInstanceOrigin("http://amphi.example")).toBe(true);
    expect(isInsecureInstanceOrigin("http://192.168.1.5:8080")).toBe(true);
  });

  it("passes https, loopback http, and non-URLs", () => {
    expect(isInsecureInstanceOrigin("https://amphi.example")).toBe(false);
    expect(isInsecureInstanceOrigin("http://localhost:4318")).toBe(false);
    expect(isInsecureInstanceOrigin("http://127.0.0.1:4318")).toBe(false);

    // URL.hostname keeps the brackets — the exemption must match
    // exactly that spelling.
    expect(isInsecureInstanceOrigin("http://[::1]:4318")).toBe(false);

    expect(isInsecureInstanceOrigin("not a url")).toBe(false);
  });
});

describe("apiFetch", () => {
  it("passes same-origin requests through untouched", async () => {
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/api/rooms", { method: "POST" });

    // Byte-identical: no base, no headers added.
    expect(fetchMock).toHaveBeenCalledWith("/api/rooms", { method: "POST" });
  });

  it("targets the instance with the bearer token in the desktop shell", async () => {
    asDesktop(true);
    setInstance("https://amphi.example");
    await storeAuthToken("https://amphi.example", "tok-1");

    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/api/rooms", { method: "POST" });

    expect(fetchMock).toHaveBeenCalledWith("https://amphi.example/api/rooms", {
      method: "POST",
      headers: { Authorization: "Bearer tok-1" },
    });
  });

  it("captures the set-auth-token header into the instance's slot", async () => {
    asDesktop(true);
    setInstance("https://amphi.example");

    const fetchMock = vi.fn(
      async () =>
        new Response("{}", { headers: { "set-auth-token": "fresh-token" } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/api/auth/sign-in/username", { method: "POST" });

    expect(await readAuthToken("https://amphi.example")).toBe("fresh-token");
  });

  it("never persists tokens in the browser (same-origin)", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("{}", {
          headers: { "set-auth-token": "should-not-store" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/api/auth/sign-in/username", { method: "POST" });

    expect(localStorage.length).toBe(0);
  });

  it("leaves absolute URLs alone (better-auth with a baseURL)", async () => {
    asDesktop(true);
    setInstance("https://amphi.example");
    await storeAuthToken("https://amphi.example", "tok-1");

    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("https://amphi.example/api/auth/get-session");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://amphi.example/api/auth/get-session",
      { headers: { Authorization: "Bearer tok-1" } },
    );
  });
});

describe("wsUrlFor", () => {
  it("mirrors the page origin in browsers", () => {
    // jsdom default location: http://localhost:3000/
    expect(wsUrlFor("/api/rooms/abc/ws")).toBe(
      "ws://localhost:3000/api/rooms/abc/ws",
    );
  });

  it("upgrades the instance scheme in the desktop shell", () => {
    asDesktop(true);
    setInstance("https://amphi.example");

    expect(wsUrlFor("/api/rooms/abc/ws")).toBe(
      "wss://amphi.example/api/rooms/abc/ws",
    );

    clearInstance();
    setInstance("http://localhost:4318");

    expect(wsUrlFor("/api/rooms/abc/ws")).toBe(
      "ws://localhost:4318/api/rooms/abc/ws",
    );
  });
});

describe("saved instance list", () => {
  it("starts empty and remembers most-recently-used first", () => {
    expect(listInstances()).toEqual([]);

    rememberInstance("https://a.example");
    rememberInstance("https://b.example");

    expect(listInstances()).toEqual(["https://b.example", "https://a.example"]);

    // Re-remembering moves to front, never duplicates.
    rememberInstance("https://a.example");

    expect(listInstances()).toEqual(["https://a.example", "https://b.example"]);
  });

  it("forgets without touching the selection (removal is a UI call)", () => {
    asDesktop(true);
    rememberInstance("https://a.example");
    setInstance("https://a.example");

    forgetInstance("https://a.example");

    expect(listInstances()).toEqual([]);
    expect(currentInstanceOrigin()).toBe("https://a.example");
  });

  it("drops tampered entries on read instead of trusting them", () => {
    localStorage.setItem(
      "amphi.instances",
      JSON.stringify({
        v: 1,
        value: [
          "https://good.example",
          "https://evil.example/path",
          "not a url",
          42,
        ],
      }),
    );

    expect(listInstances()).toEqual(["https://good.example"]);
  });
});

describe("probeInstance", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts a healthy Amphitheater AND forces the preflight path", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true, name: "amphitheater" }), {
          status: 200,
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(await probeInstance("https://amphi.example")).toBe("ok");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://amphi.example/api/health",
      // The custom header is the point: a cross-origin door that
      // can't pass a preflight must fail HERE, not at first sign-in.
      expect.objectContaining({ headers: { "x-amphi-probe": "1" } }),
    );
  });

  it("refuses wrong servers, bad statuses, and network failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ name: "nginx" }), { status: 200 }),
      ),
    );
    expect(await probeInstance("https://wrong.example")).toBe(
      "notAmphitheater",
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nope", { status: 502 })),
    );
    expect(await probeInstance("https://down.example")).toBe("unreachable");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    expect(await probeInstance("https://dead.example")).toBe("unreachable");
  });
});
