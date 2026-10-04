import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAuth } from "../src/auth.js";
import { buildApp } from "../src/app.js";
import { openDatabase, type Db } from "../src/db/connection.js";
import { user as userTable } from "../src/db/schema.js";
import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";

const PASSWORD = "correct horse battery staple";

let app: FastifyInstance;
let db: Db;
let sqlite: DatabaseSync;

beforeAll(async () => {
  ({ db, sqlite } = openDatabase(":memory:"));
  app = await buildApp({ auth: createAuth(db), db });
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
