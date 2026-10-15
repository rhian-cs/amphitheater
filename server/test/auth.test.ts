import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildTestApp } from "./helpers.js";
import type { Db } from "../src/db/connection.js";
import { user as userTable } from "../src/db/schema.js";
import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";

const PASSWORD = "correct horse battery staple";

let app: FastifyInstance;
let db: Db;
let sqlite: DatabaseSync;

beforeAll(async () => {
  ({ app, db, sqlite } = await buildTestApp());
});

afterAll(async () => {
  await app.close();
  sqlite.close();
});

function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const setCookie = response.headers["set-cookie"] as string | string[] | undefined;
  const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;

  return (first ?? "").split(";")[0] ?? "";
}

describe("auth: first-admin bootstrap race (audit L4)", () => {
  // A fresh app per run: the race only exists on a virgin database.
  // Both sign-ups are fired before either response settles, so both
  // pass the closed-registration count — that stray-account race is
  // the reachable half of L4. This test pins the crown-jewel half:
  // whatever the interleaving, exactly one admin. (On this stack the
  // old count-then-stamp survived this race too — microtask-atomic
  // stamp→insert on the sync driver — but that safety was incidental;
  // the atomic claim makes it structural, and this keeps it pinned.)
  it("two concurrent first sign-ups yield exactly one admin", async () => {
    const race = await buildTestApp();

    try {
      const [a, b] = await Promise.all([
        race.app.inject({
          method: "POST",
          url: "/api/auth/sign-up/email",
          payload: {
            username: "racera",
            password: PASSWORD,
            name: "Racer A",
          },
        }),
        race.app.inject({
          method: "POST",
          url: "/api/auth/sign-up/email",
          payload: {
            username: "racerb",
            password: PASSWORD,
            name: "Racer B",
          },
        }),
      ]);

      // Both sign-ups complete without a server error. Either may
      // be the 403 — which one's gate ran before the other's insert
      // is scheduling noise; sometimes BOTH succeed (the stray
      // plain account, the accepted residual). The invariant that
      // matters is below.
      expect(a.statusCode).toBeLessThan(500);
      expect(b.statusCode).toBeLessThan(500);

      const admins = await race.db
        .select()
        .from(userTable)
        .where(eq(userTable.role, "admin"));

      expect(admins).toHaveLength(1);
      expect(["racera", "racerb"]).toContain(admins[0]?.username);
    } finally {
      await race.app.close();
      race.sqlite.close();
    }
  });
});

describe("auth: setup, closed registration, sessions (3b/3c)", () => {
  it("setup state flips once the first account exists", async () => {
    const before = await app.inject({ method: "GET", url: "/api/setup" });

    expect(before.json()).toEqual({ needsSetup: true });

    await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      payload: { username: "Root", password: PASSWORD, name: "Root" },
    });

    const after = await app.inject({ method: "GET", url: "/api/setup" });

    expect(after.json()).toEqual({ needsSetup: false });
  });

  it("the first account is the admin, with a synthetic email and normalized username", async () => {
    const [row] = await db
      .select()
      .from(userTable)
      .where(eq(userTable.username, "root"));

    expect(row?.role).toBe("admin");
    expect(row?.email).toBe("root@users.amphi.internal");
  });

  it("closed registration: a second self-serve signup is forbidden", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      payload: { username: "intruder", password: PASSWORD, name: "Intruder" },
    });

    expect(response.statusCode).toBe(403);
  });

  it("sign-in rejects a wrong password", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/username",
      payload: { username: "root", password: "wrong" },
    });

    expect(response.statusCode).toBe(401);
  });

  it("sign-in succeeds and the session knows its user", async () => {
    const signIn = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/username",
      payload: { username: "root", password: PASSWORD },
    });

    expect(signIn.statusCode).toBe(200);

    const session = await app.inject({
      method: "GET",
      url: "/api/auth/get-session",
      headers: { cookie: cookieFrom(signIn) },
    });

    expect(session.statusCode).toBe(200);
    expect(session.json().user).toMatchObject({ username: "root", role: "admin" });
  });

  it("sign-in with an unknown username is rejected", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/username",
      payload: { username: "ghost", password: PASSWORD },
    });

    expect(response.statusCode).toBe(401);
  });

  it("room creation needs a session (3d)", async () => {
    const anonymous = await app.inject({ method: "POST", url: "/api/rooms" });

    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.json()).toEqual({ error: "sign in to create rooms" });
  });

  it("room creation succeeds for a signed-in account (3d)", async () => {
    const signIn = await app.inject({
      method: "POST",
      url: "/api/auth/sign-in/username",
      payload: { username: "root", password: PASSWORD },
    });

    const created = await app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: cookieFrom(signIn) },
    });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ id: expect.any(String) });
  });
});
