import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildTestApp } from "./helpers.js";
import type { FastifyInstance } from "fastify";
import type { DatabaseSync } from "node:sqlite";
import type { Db } from "../src/db/connection.js";

/**
 * 3f: bearer auth — the desktop app's path. It lives on a different
 * origin, so cookies are out; the bearer plugin moves the session
 * token into the Authorization header and hands it over in a
 * set-auth-token response header at sign-in. These tests prove the
 * whole chain with no cookie anywhere.
 */

const PASSWORD = "correct horse battery staple";

let app: FastifyInstance;
let db: Db;
let sqlite: DatabaseSync;
let token: string;

beforeAll(async () => {
  ({ app, db, sqlite } = await buildTestApp());

  await app.inject({
    method: "POST",
    url: "/api/auth/sign-up/email",
    payload: { username: "root", password: PASSWORD, name: "Root" },
  });

  const signIn = await app.inject({
    method: "POST",
    url: "/api/auth/sign-in/username",
    payload: { username: "root", password: PASSWORD },
  });

  token = String(signIn.headers["set-auth-token"] ?? "");
});

afterAll(async () => {
  await app.close();
  sqlite.close();
});

describe("bearer auth (3f)", () => {
  it("sign-in hands the session token to non-cookie clients", () => {
    expect(token).to.be.a("string").and.to.have.length.greaterThan(0);
  });

  it("authorizes room creation with no cookie", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).to.equal(201);
    expect(res.json()).to.have.property("id");
  });

  it("authorizes the admin API with no cookie", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/admin/rooms",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).to.equal(200);
  });

  it("rejects a garbage token", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { authorization: "Bearer not-a-real-token" },
    });

    expect(res.statusCode).to.equal(401);
  });

  it("still rejects anonymous requests", async () => {
    const res = await app.inject({ method: "POST", url: "/api/rooms" });

    expect(res.statusCode).to.equal(401);
  });
});
