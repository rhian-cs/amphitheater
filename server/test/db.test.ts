import { rmSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { openAppDatabase } from "../src/db/connection.js";
import { session, user } from "../src/db/schema.js";

/** Re-openable temp dir proves the on-disk migration path, not just :memory:. */
const dir = mkdtempSync(join(tmpdir(), "amphi-db-"));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("database + migrations (3a)", () => {
  it("applies committed migrations to a fresh in-memory database", () => {
    const { db, sqlite } = openAppDatabase(":memory:");

    db.insert(user)
      .values({ id: "u1", name: "Ada", email: "ada@amphi.local" })
      .run();

    const rows = db.select().from(user).where(eq(user.id, "u1")).all();

    expect(rows).toHaveLength(1);
    expect(rows[0]?.email).toBe("ada@amphi.local");
    // plugin columns exist with their defaults
    expect(rows[0]?.role).toBe("user");
    expect(rows[0]?.emailVerified).toBe(false);

    sqlite.close();
  });

  it("enforces the unique username constraint", () => {
    const { db, sqlite } = openAppDatabase(":memory:");

    db.insert(user)
      .values({ id: "u1", name: "Ada", email: "a@amphi.local", username: "ada" })
      .run();

    expect(() =>
      db.insert(user)
        .values({ id: "u2", name: "Imp", email: "i@amphi.local", username: "ada" })
        .run(),
    ).toThrow();

    sqlite.close();
  });

  it("cascades user deletion to sessions (FK enforcement is on)", () => {
    const { db, sqlite } = openAppDatabase(":memory:");

    db.insert(user).values({ id: "u1", name: "Ada", email: "a@amphi.local" }).run();
    db.insert(session)
      .values({
        id: "s1",
        token: "tok",
        expiresAt: new Date("2030-01-01T00:00:00Z"),
        userId: "u1",
      })
      .run();

    db.delete(user).where(eq(user.id, "u1")).run();

    expect(db.select().from(session).all()).toHaveLength(0);

    sqlite.close();
  });

  it("re-opening a file database is idempotent (migrations skip)", () => {
    const path = join(dir, "reopen.db");

    const first = openAppDatabase(path);
    first.sqlite.close();

    const second = openAppDatabase(path); // would throw on re-applying 0000

    expect(
      second.sqlite.prepare("select count(*) from user").get(),
    ).toEqual({ "count(*)": 0 });
    second.sqlite.close();
  });
});
