import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createAuth } from "../src/auth.js";
import {
  openAppDatabase,
  openMetricsDatabase,
} from "../src/db/connection.js";
import { bootstrapAdmin } from "./helpers.js";

/**
 * ROOM1's headline, at the composition root: a room created on one
 * process is still a room on the next process over the same database
 * file — that's the deploy. Graceful restarts (SIGTERM → sockets
 * closed → rooms persisted empty with a fresh TTL) restore with their
 * stored expiry; rooms whose TTL passed while the process was down
 * stay dead. The occupied-at-shutdown re-arm path is registry unit
 * cover (an in-process graceful close always marks rooms empty first).
 */

const DIR = join(tmpdir(), `amphi-roompersist-${process.pid}-${Date.now()}`);
const PATH = join(DIR, "amphi.db");

/** Fresh metrics db per app: throwaway in-memory is exactly right —
 * this test is about the APP database's room rows. */
function metrics(): ReturnType<typeof openMetricsDatabase> {
  return openMetricsDatabase(":memory:");
}

afterAll(() => {
  rmSync(DIR, { recursive: true, force: true });
});

describe("room persistence across restarts (ROOM1)", () => {
  it("a room minted before a restart exists after it", async () => {
    // --- Process A: mint the room, then "deploy".
    const first = openAppDatabase(PATH);
    const appA = await buildApp({
      auth: createAuth(first.db),
      db: first.db,
      metricsDb: metrics().db,
    });

    const cookie = await bootstrapAdmin(appA);
    const res = await appA.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie },
    });
    if (res.statusCode !== 201) throw new Error(`create failed: ${res.body}`);
    const { id } = res.json() as { id: string };

    await appA.close();
    first.sqlite.close();

    // --- Process B: same database file, fresh everything else.
    const second = openAppDatabase(PATH);
    const appB = await buildApp({
      auth: createAuth(second.db),
      db: second.db,
      metricsDb: metrics().db,
    });

    const gone = await appB.inject({ method: "GET", url: `/api/rooms/${id}` });
    expect(gone.statusCode).toBe(200);
    expect(gone.json()).toMatchObject({ id, peerCount: 0 });

    // Still one logical room: the registry knows it, cap accounting
    // included (this app can mint maxRooms - 1 more).
    const again = await appB.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie: await bootstrapAdmin(appB) },
    });
    expect(again.statusCode).toBe(201);

    await appB.close();
    second.sqlite.close();
  });

  it("a room whose TTL passed while down stays dead", async () => {
    let fakeNow = 0;

    const first = openAppDatabase(PATH);
    const appA = await buildApp({
      auth: createAuth(first.db),
      db: first.db,
      metricsDb: metrics().db,
      ttlMs: 1_000,
      now: () => fakeNow,
    });

    const cookie = await bootstrapAdmin(appA);
    const res = await appA.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie },
    });
    if (res.statusCode !== 201) throw new Error(`create failed: ${res.body}`);
    const { id } = res.json() as { id: string };

    await appA.close();
    first.sqlite.close();

    // Boot long after the (never-occupied) room's expiry.
    fakeNow = 5_000;
    const second = openAppDatabase(PATH);
    const appB = await buildApp({
      auth: createAuth(second.db),
      db: second.db,
      metricsDb: metrics().db,
      now: () => fakeNow,
    });

    const gone = await appB.inject({ method: "GET", url: `/api/rooms/${id}` });
    expect(gone.statusCode).toBe(404);

    await appB.close();
    second.sqlite.close();
  });
});
