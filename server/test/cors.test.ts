import { describe, expect, it } from "vitest";
import { bootstrapAdmin, buildTestApp } from "./helpers.js";

/**
 * Cross-origin REST for the desktop shell (5b): the app://shell
 * origin gets real CORS — preflight included — and set-auth-token
 * must be exposed or the desktop could never read its sign-in
 * token (3f). Unlisted origins get nothing.
 */
describe("CORS", () => {
  it("answers preflights for the desktop origin with the token exposed", async () => {
    const { app } = await buildTestApp();

    const res = await app.inject({
      method: "OPTIONS",
      url: "/api/rooms",
      headers: {
        origin: "app://shell",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    });

    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe("app://shell");
    // Without this, fetch from the shell can't read set-auth-token.
    expect(res.headers["access-control-expose-headers"]).toContain(
      "set-auth-token",
    );
    expect(res.headers["access-control-allow-headers"]).toContain(
      "content-type",
    );
  });

  it("reflects the desktop origin on plain requests", async () => {
    const { app } = await buildTestApp();

    const res = await app.inject({
      method: "GET",
      url: "/api/health",
      headers: { origin: "app://shell" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe("app://shell");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("still serves the dev Vite origins", async () => {
    const { app } = await buildTestApp();

    const res = await app.inject({
      method: "GET",
      url: "/api/health",
      headers: { origin: "http://localhost:5173" },
    });

    expect(res.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
  });

  it("gives unlisted origins no CORS headers (the request still runs)", async () => {
    const { app } = await buildTestApp();

    const res = await app.inject({
      method: "GET",
      url: "/api/health",
      headers: { origin: "http://evil.example" },
    });

    // Served (same-origin rules don't apply to curl-ish clients), but
    // with no CORS grant the browser will block the response.
    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("answers preflights with Authorization allowed for the desktop", async () => {
    const { app } = await buildTestApp();

    const res = await app.inject({
      method: "OPTIONS",
      url: "/api/rooms",
      headers: {
        origin: "app://shell",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization",
      },
    });

    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-headers"]).toContain(
      "authorization",
    );
  });
});

describe("Better Auth vs the desktop origin", () => {
  it("lets app://shell sign in (trustedOrigins) and hands over the token", async () => {
    const { app } = await buildTestApp();
    const cookie = await bootstrapAdmin(app);

    // The desktop shell's sign-in POST arrives with this Origin; a
    // trustedOrigins miss would be better-auth's own 403 before any
    // CORS consideration.
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/username",
      headers: { origin: "app://shell", cookie },
      payload: { username: "root", password: "bootstrap-password-1" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["set-auth-token"]).toBeTruthy();
  });
});
