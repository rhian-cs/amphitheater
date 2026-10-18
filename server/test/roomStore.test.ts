import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { openAppDatabase } from "../src/db/connection.js";
import { createRoomStore, type StoredRoom } from "../src/db/roomStore.js";

/** One row, fields overridden per case. */
function row(over: Partial<StoredRoom> = {}): StoredRoom {
  return {
    id: "aaaabbbbccccdddd",
    createdAt: 1_000,
    ttlMs: 3_600_000,
    expiresAt: 1_000 + 3_600_000,
    occupied: false,
    ...over,
  };
}

/** A real database on disk — restore is only real if a second open
 * sees what the first wrote (that's the deploy). */
const DIR = join(tmpdir(), `amphi-roomstore-${process.pid}-${Date.now()}`);
const PATH = join(DIR, "amphi.db");

afterAll(() => {
  rmSync(DIR, { recursive: true, force: true });
});

describe("room store (ROOM1)", () => {
  it("round-trips rows across database close and reopen", () => {
    const first = openAppDatabase(PATH);
    const store = createRoomStore(first.db);

    store.upsert(row());
    store.upsert(row({ id: "bbbbccccddddeeee", createdAt: 2_000 }));

    first.sqlite.close();

    const second = openAppDatabase(PATH);
    const restored = createRoomStore(second.db).list();

    expect(restored).toEqual([
      row(),
      row({ id: "bbbbccccddddeeee", createdAt: 2_000 }),
    ]);

    second.sqlite.close();
  });

  it("upsert refreshes bookkeeping but never createdAt", () => {
    const { db, sqlite } = openAppDatabase(":memory:");
    const store = createRoomStore(db);

    store.upsert(row());
    store.upsert(row({ createdAt: 9_999, ttlMs: 60_000, expiresAt: 5_000, occupied: true }));

    expect(store.list()).toEqual([
      {
        id: "aaaabbbbccccdddd",
        createdAt: 1_000, // identity, immutable
        ttlMs: 60_000,
        expiresAt: 5_000,
        occupied: true,
      },
    ]);

    sqlite.close();
  });

  it("remove deletes exactly one row", () => {
    const { db, sqlite } = openAppDatabase(":memory:");
    const store = createRoomStore(db);

    store.upsert(row());
    store.upsert(row({ id: "bbbbccccddddeeee" }));
    store.remove("aaaabbbbccccdddd");

    expect(store.list().map((r) => r.id)).toEqual(["bbbbccccddddeeee"]);

    sqlite.close();
  });

  it("writes are best-effort: a broken table reports, never throws", () => {
    const { db, sqlite } = openAppDatabase(":memory:");
    const onError = vi.fn();
    const store = createRoomStore(db, { onError });

    sqlite.exec("DROP TABLE room");

    expect(() => store.upsert(row())).not.toThrow();
    expect(() => store.remove("aaaabbbbccccdddd")).not.toThrow();
    expect(onError).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenNthCalledWith(
      1,
      "upsert",
      "aaaabbbbccccdddd",
      expect.any(Error),
    );

    sqlite.close();
  });

  it("list throws on a broken database — boot must not boot blind", () => {
    const { db, sqlite } = openAppDatabase(":memory:");
    const store = createRoomStore(db);

    sqlite.exec("DROP TABLE room");

    expect(() => store.list()).toThrow();

    sqlite.close();
  });
});
