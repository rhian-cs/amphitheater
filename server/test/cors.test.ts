import { describe, expect, it } from "vitest";
import { bootstrapAdmin, buildTestApp } from "./helpers.js";

/**
 * Cross-origin REST for the dev Vite client (and env extras): real
 * CORS, preflight included, credentials on — the session cookie is
 * the auth, so it must ride. Unlisted origins get nothing.
 */
describe("CORS", () => {
  it("answers preflights for the dev Vite origin", async () => {
    const { app } = await buildTestApp();

    const res = await app.inject({
      method: "OPTIONS",
      url: "/api/rooms",
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    });

    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    expect(res.headers["access-control-allow-headers"]).toContain(
      "content-type",
    );
  });

  it("reflects the dev Vite origin on plain requests", async () => {
    const { app } = await buildTestApp();

    const res = await app.inject({
      method: "GET",
      url: "/api/health",
      headers: { origin: "http://localhost:5173" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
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

  it("gives the retired desktop origin (app://shell) no CORS grant", async () => {
    // The Electron shell served the client from this scheme origin;
    // with the app gone it is exactly as strange as evil.example to
    // every cross-origin gate. (The ws origin gate refuses it too —
    // pinned in ws.test.ts; better-auth itself does not 403 non-http
    // origins, which is why CORS is the meaningful browser-side pin.)
    const { app } = await buildTestApp();

    const res = await app.inject({
      method: "GET",
      url: "/api/health",
      headers: { origin: "app://shell" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("exposes no response headers — nothing cross-origin needs to read one", async () => {
    // The retired set-auth-token hand-off was the only consumer of
    // exposedHeaders; its absence is pinned so it cannot silently
    // return with whatever plugin adds it next.
    const { app } = await buildTestApp();

    const res = await app.inject({
      method: "OPTIONS",
      url: "/api/rooms",
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "POST",
      },
    });

    expect(res.headers["access-control-expose-headers"]).toBeUndefined();
  });
});

describe("Better Auth vs cross-origin sign-in", () => {
  it("lets the dev Vite origin sign in (trustedOrigins)", async () => {
    const { app } = await buildTestApp();
    const cookie = await bootstrapAdmin(app);

    // Dev's cross-origin POST arrives with this Origin; a
    // trustedOrigins miss would be better-auth's own 403 before any
    // CORS consideration.
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/username",
      headers: { origin: "http://localhost:5173", cookie },
      payload: { username: "root", password: "bootstrap-password-1" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["set-cookie"]).toContain("better-auth.session_token");
  });

  it("never emits set-auth-token — the plaintext hand-off is buried", async () => {
    // The bearer plugin mirrored the fresh session token into this
    // response header; with it gone, the httpOnly cookie is the one
    // copy a sign-in produces. Pinned so no future plugin can hand a
    // plaintext token back without a test failing.
    const { app } = await buildTestApp();
    const cookie = await bootstrapAdmin(app);

    const res = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/username",
      headers: { cookie },
      payload: { username: "root", password: "bootstrap-password-1" },
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["set-cookie"]).toContain("better-auth.session_token");
    expect(res.headers["set-auth-token"]).toBeUndefined();
  });
});
