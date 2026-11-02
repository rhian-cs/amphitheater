import { describe, expect, it } from "vitest";
import { LAYER_DEFAULT_PORT } from "@amphi/shared/layer";
import { buildTestApp } from "./helpers.js";

/* The Audio Layer's loopback probe and WebSocket die at the page's
 * own CSP if helmet's defaults stand: no connect-src entry means
 * `default-src 'self'` refuses 127.0.0.1, and
 * upgrade-insecure-requests rewrites the plain-HTTP daemon URL to
 * https before connect-src could even match. Found in the first
 * real browser pass (Windows, 2026-11-02) — the Node smokes and the
 * vitest fakes never see CSP, so only the served page catches it. */

describe("content security policy", () => {
  it("lets the page reach the loopback daemon (http + ws)", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/" });

    const csp = response.headers["content-security-policy"] as string;

    expect(csp).toContain(`connect-src 'self'`);
    expect(csp).toContain(`http://127.0.0.1:${LAYER_DEFAULT_PORT}`);
    expect(csp).toContain(`ws://127.0.0.1:${LAYER_DEFAULT_PORT}`);
  });

  it("drops upgrade-insecure-requests (the daemon is plain HTTP on loopback)", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/" });

    const csp = response.headers["content-security-policy"] as string;

    expect(csp).not.toContain("upgrade-insecure-requests");
    // The rest of helmet's defaults survive the override.
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
  });
});
