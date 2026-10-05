import { describe, expect, it } from "vitest";
import { DESKTOP_CSP, DESKTOP_DEV_CSP } from "../src/csp.js";

describe("desktop CSP", () => {
  it("denies by default and names script-src self", () => {
    expect(DESKTOP_CSP).toContain("default-src 'none'");
    expect(DESKTOP_CSP).toContain("script-src 'self'");
    // The line that matters: no inline scripts in production.
    expect(DESKTOP_CSP).not.toContain("script-src 'self' 'unsafe-inline'");
  });

  it("lets the desktop reach any user-chosen instance", () => {
    // Jellyfin model — instances can't be enumerated ahead of time.
    // http/ws included: user-chosen instances may be plain http (LAN,
    // localhost) — the Jellyfin model can't assume https.
    expect(DESKTOP_CSP).toContain(
      "connect-src 'self' http: https: ws: wss: blob:",
    );
  });

  it("relaxes only scripts for Vite HMR in dev", () => {
    expect(DESKTOP_DEV_CSP).toContain("script-src 'self' 'unsafe-inline'");
    // Everything else matches production.
    expect(DESKTOP_DEV_CSP).toContain("default-src 'none'");
  });
});
