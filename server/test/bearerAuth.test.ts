import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildTestApp } from "./helpers.js";
import { buildApp } from "../src/app.js";
import { createAuth } from "../src/auth.js";
import { openAppDatabase, openMetricsDatabase } from "../src/db/connection.js";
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
    // The desktop shell's origin — the set-auth-token hand-off is
    // gated to it (audit M2, see the gate tests below).
    headers: { origin: "app://shell" },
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

describe("set-auth-token hand-off gate (audit M2)", () => {
  /** A fresh sign-in with chosen headers — the gate's input is Origin. */
  const signInFrom = async (headers?: Record<string, string>) =>
    app.inject({
      method: "POST",
      url: "/api/auth/sign-in/username",
      ...(headers === undefined ? {} : { headers }),
      payload: { username: "root", password: PASSWORD },
    });

  it("hands the token to the desktop shell origin", async () => {
    const res = await signInFrom({ origin: "app://shell" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["set-auth-token"]).toBeTruthy();
  });

  it("hands the token to the dev Vite origins (desktop in dev)", async () => {
    const res = await signInFrom({ origin: "http://localhost:5173" });

    expect(res.statusCode).toBe(200);
    expect(res.headers["set-auth-token"]).toBeTruthy();
  });

  it("strips the token for the instance's own origin — the XSS shape", async () => {
    // A same-origin browser POST carries the instance's Origin (host
    // and Origin match — same-origin is what better-auth trusts); a
    // hypothetical XSS there could read any response header. The
    // sign-in itself is unaffected — the browser keeps its cookie.
    const res = await signInFrom({
      origin: "http://localhost:3000",
      host: "localhost:3000",
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["set-auth-token"]).toBeUndefined();
    expect(res.headers["set-cookie"]).toContain("better-auth.session_token");
  });

  it("strips the token when no Origin is present (curl-shaped)", async () => {
    const res = await signInFrom();

    expect(res.statusCode).toBe(200);
    expect(res.headers["set-auth-token"]).toBeUndefined();
    expect(res.headers["set-cookie"]).toContain("better-auth.session_token");
  });

  it("does not hand the token to env-extra origins — web uses cookies", async () => {
    // The production wiring for a second operator-run origin: it is
    // TRUSTED (Better Auth + CORS) but stays a cookie origin — the
    // hand-off is the desktop's, not a property of trust.
    const mirror = "https://mirror.operator.example";
    const { db: extraDb, sqlite: extraSqlite } = openAppDatabase(":memory:");
    const { db: extraMetricsDb, sqlite: extraMetricsSqlite } =
      openMetricsDatabase(":memory:");
    const extraApp = await buildApp({
      auth: createAuth(extraDb, { allowedOrigins: [mirror] }),
      db: extraDb,
      metricsDb: extraMetricsDb,
      allowedOrigins: [mirror],
    });

    try {
      await extraApp.inject({
        method: "POST",
        url: "/api/auth/sign-up/email",
        headers: { origin: mirror },
        payload: { username: "mirror", password: PASSWORD, name: "Mirror" },
      });
      const res = await extraApp.inject({
        method: "POST",
        url: "/api/auth/sign-in/username",
        headers: { origin: mirror },
        payload: { username: "mirror", password: PASSWORD },
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["set-auth-token"]).toBeUndefined();
      expect(res.headers["set-cookie"]).toContain("better-auth.session_token");
    } finally {
      await extraApp.close();
      extraSqlite.close();
      extraMetricsSqlite.close();
    }
  });
});
