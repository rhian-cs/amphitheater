import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bootstrapAdmin, buildTestApp } from "./helpers.js";
import type { Db } from "../src/db/connection.js";
import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";

let app: FastifyInstance;
let db: Db;
let sqlite: DatabaseSync;
let metricsSqlite: DatabaseSync;
let adminCookie: string;

beforeAll(async () => {
  ({ app, db, sqlite, metricsSqlite } = await buildTestApp());
  adminCookie = await bootstrapAdmin(app);
});

afterAll(async () => {
  await app.close();
  sqlite.close();
  metricsSqlite.close();
});

describe("admin pane API (3e)", () => {
  it("keeps anonymous and non-admin sessions out", async () => {
    const anon = await app.inject({ method: "GET", url: "/api/admin/users" });

    expect(anon.statusCode).toBe(403);

    const anonVitals = await app.inject({
      method: "GET",
      url: "/api/admin/vitals",
    });

    expect(anonVitals.statusCode).toBe(403);

    const anonNetwork = await app.inject({
      method: "GET",
      url: "/api/admin/network",
    });

    expect(anonNetwork.statusCode).toBe(403);
  });

  it("rejects invalid usernames for account creation", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/admin/users",
      headers: { cookie: adminCookie },
      payload: { username: "no" },
    });

    expect(response.statusCode).toBe(422);
  });

  it("creates an account whose one-time password actually signs in", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/admin/users",
      headers: { cookie: adminCookie },
      payload: { username: "watcher" },
    });

    expect(created.statusCode).toBe(201);

    const { username, oneTimePassword } = created.json();

    expect(username).toBe("watcher");
    expect(oneTimePassword).toMatch(/^[A-Za-z0-9_-]{12}$/);

    // The hand-off is only useful if it opens the door.
    const signIn = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/username",
      payload: { username: "watcher", password: oneTimePassword },
    });

    expect(signIn.statusCode).toBe(200);

    // Plain accounts can mint rooms (3d gates on *an* account).
    const setCookie = signIn.headers["set-cookie"] as
      | string
      | string[];
    const watcherCookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie)
      ?.split(";")[0];

    const room = await app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: watcherCookie },
    });

    expect(room.statusCode).toBe(201);
  });

  it("refuses duplicate usernames", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/admin/users",
      headers: { cookie: adminCookie },
      payload: { username: "watcher" },
    });

    expect(response.statusCode).toBe(409);
  });

  it("lists rooms with live occupancy for the admin", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: adminCookie },
    });

    const roomId = created.json().id;

    const listed = await app.inject({
      method: "GET",
      url: "/api/admin/rooms",
      headers: { cookie: adminCookie },
    });

    expect(listed.statusCode).toBe(200);
    expect(listed.json().rooms).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: roomId, peerCount: 0 }),
      ]),
    );
  });

  it("serves phase-1 vitals (memory/CPU/uptime) to the admin (9b)", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/admin/vitals",
      headers: { cookie: adminCookie },
    });

    expect(response.statusCode).toBe(200);

    const vitals = response.json();

    expect(vitals.startedAt).toBeLessThanOrEqual(vitals.now);
    expect(vitals.uptimeMs).toBeGreaterThanOrEqual(0);
    expect(vitals.process.rssBytes).toBeGreaterThan(0);
    expect(vitals.process.maxRssBytes).toBeGreaterThan(0);
    expect(vitals.memory.totalBytes).toBeGreaterThan(0);

    // The test app never shares, so the lazy worker stays unspawned.
    expect(vitals.worker).toBeNull();
  });

  it("serves windowed network history (phase 2) with window fallback", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/admin/network",
      headers: { cookie: adminCookie },
    });

    expect(response.statusCode).toBe(200);

    const history = response.json();

    expect(history.window).toBe("24h"); // default
    expect(history.bucketMs).toBeGreaterThan(0);
    expect(Array.isArray(history.points)).toBe(true);
    expect(Array.isArray(history.rooms)).toBe(true);

    const week = await app.inject({
      method: "GET",
      url: "/api/admin/network?window=7d",
      headers: { cookie: adminCookie },
    });

    expect(week.json().window).toBe("7d");

    const allTime = await app.inject({
      method: "GET",
      url: "/api/admin/network?window=all",
      headers: { cookie: adminCookie },
    });

    expect(allTime.json().window).toBe("all");

    const bogus = await app.inject({
      method: "GET",
      url: "/api/admin/network?window=99y",
      headers: { cookie: adminCookie },
    });

    expect(bogus.json().window).toBe("24h"); // bad param, sane default
  });

  it("rejects unknown roles", async () => {
    const listed = await app.inject({
      method: "GET",
      url: "/api/admin/users",
      headers: { cookie: adminCookie },
    });

    const watcher = listed.json().users.find((u: { username: string }) => u.username === "watcher");

    const response = await app.inject({
      method: "POST",
      url: `/api/admin/users/${watcher.id}/role`,
      headers: { cookie: adminCookie },
      payload: { role: "superuser" },
    });

    expect(response.statusCode).toBe(422);
  });

  it("guards the last admin from demotion and deletion (3c)", async () => {
    const listed = await app.inject({
      method: "GET",
      url: "/api/admin/users",
      headers: { cookie: adminCookie },
    });

    const users = listed.json().users;
    const root = users.find((u: { username: string }) => u.username === "root");
    const watcher = users.find((u: { username: string }) => u.username === "watcher");

    // Two admins: either may be demoted…
    await app.inject({
      method: "POST",
      url: `/api/admin/users/${watcher.id}/role`,
      headers: { cookie: adminCookie },
      payload: { role: "admin" },
    });

    const demoteWatcher = await app.inject({
      method: "POST",
      url: `/api/admin/users/${watcher.id}/role`,
      headers: { cookie: adminCookie },
      payload: { role: "user" },
    });

    expect(demoteWatcher.statusCode).toBe(200);

    // …but the sole admin may not be demoted or deleted.
    const demoteRoot = await app.inject({
      method: "POST",
      url: `/api/admin/users/${root.id}/role`,
      headers: { cookie: adminCookie },
      payload: { role: "user" },
    });

    expect(demoteRoot.statusCode).toBe(409);
    expect(demoteRoot.json()).toEqual({ error: "last admin" });

    const deleteRoot = await app.inject({
      method: "DELETE",
      url: `/api/admin/users/${root.id}`,
      headers: { cookie: adminCookie },
    });

    expect(deleteRoot.statusCode).toBe(409);
  });

  it("deletes a non-admin account cleanly", async () => {
    const listed = await app.inject({
      method: "GET",
      url: "/api/admin/users",
      headers: { cookie: adminCookie },
    });

    const watcher = listed.json().users.find((u: { username: string }) => u.username === "watcher");

    const response = await app.inject({
      method: "DELETE",
      url: `/api/admin/users/${watcher.id}`,
      headers: { cookie: adminCookie },
    });

    expect(response.statusCode).toBe(200);
  });
});
