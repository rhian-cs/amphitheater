import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildTestApp } from "./helpers.js";

/** A stand-in built SPA: shell + one hashed asset, like client/dist. */
const dist = mkdtempSync(join(tmpdir(), "amphi-dist-"));

mkdirSync(join(dist, "assets"));
writeFileSync(
  join(dist, "index.html"),
  "<!doctype html><html><body>amphi-shell</body></html>",
);
writeFileSync(join(dist, "assets", "app-abc123.js"), "console.log('app');");

afterAll(() => {
  rmSync(dist, { recursive: true, force: true });
});

describe("static serving + SPA fallback (2e)", () => {
  it("serves the shell at / and hashed assets with the recipe's caching", async () => {
    const { app } = await buildTestApp({ clientDist: dist });

    const root = await app.inject({ method: "GET", url: "/" });
    const asset = await app.inject({ method: "GET", url: "/assets/app-abc123.js" });

    expect(root.statusCode).toBe(200);
    expect(root.headers["content-type"]).toContain("text/html");
    expect(root.headers["cache-control"]).toBe("no-cache");
    expect(root.body).toContain("amphi-shell");

    // Hashed filenames are their own cache keys: immutable is safe there.
    expect(asset.statusCode).toBe(200);
    expect(asset.headers["content-type"]).toContain("javascript");
    expect(asset.headers["cache-control"]).toContain("immutable");
    expect(asset.body).toContain("console.log");
  });

  it("falls back to the shell — uncached — for client-side routes", async () => {
    const { app } = await buildTestApp({ clientDist: dist });

    const deepLink = await app.inject({
      method: "GET",
      url: "/r/0123456789abcdef",
    });

    expect(deepLink.statusCode).toBe(200);
    expect(deepLink.headers["content-type"]).toContain("text/html");
    expect(deepLink.headers["cache-control"]).toBe("no-cache");
    expect(deepLink.body).toContain("amphi-shell");
  });

  it("keeps JSON 404s for unknown API routes and non-GET page paths", async () => {
    const { app } = await buildTestApp({ clientDist: dist });

    const api = await app.inject({ method: "GET", url: "/api/definitely-not-a-route" });
    const post = await app.inject({ method: "POST", url: "/r/0123456789abcdef" });

    expect(api.statusCode).toBe(404);
    expect(api.json()).toEqual({ error: "not found" });

    expect(post.statusCode).toBe(404);
    expect(post.json()).toEqual({ error: "not found" });
  });

  it("stays API-only when no client build exists", async () => {
    const { app } = await buildTestApp({
      clientDist: join(tmpdir(), "amphi-no-such-dist"),
    });

    const response = await app.inject({
      method: "GET",
      url: "/r/0123456789abcdef",
    });

    expect(response.statusCode).toBe(404);
  });
});
