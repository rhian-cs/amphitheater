import { isRoomId, ROOM_ID_PATTERN, ROOM_TTL_MS } from "@amphi/shared";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { createRegistry } from "../src/rooms.js";

describe("room registry (unit)", () => {
  it("mints well-formed lowercase 16-hex ids", () => {
    const reg = createRegistry();
    for (let i = 0; i < 50; i++) {
      const res = reg.create();
      if (!res.ok) throw new Error("unexpected cap hit");
      expect(res.room.id).toMatch(ROOM_ID_PATTERN);
      expect(res.room.ttlMs).toBe(ROOM_TTL_MS);
      expect(Number.isFinite(res.room.createdAt)).toBe(true);
    }
  });

  it("never mints duplicate ids", () => {
    const reg = createRegistry({ maxRooms: 500 });
    const ids = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const res = reg.create();
      if (!res.ok) throw new Error("unexpected cap hit");
      ids.add(res.room.id);
    }
    expect(ids.size).toBe(200);
  });

  it("refuses creation past maxRooms", () => {
    const reg = createRegistry({ maxRooms: 2 });
    expect(reg.create().ok).toBe(true);
    expect(reg.create().ok).toBe(true);
    const third = reg.create();
    expect(third.ok).toBe(false);
    if (!third.ok) expect(third.reason).toBe("max_rooms");
    expect(reg.size).toBe(2);
  });

  it("get: known id → room; unknown or malformed → undefined", () => {
    const reg = createRegistry();
    const res = reg.create();
    if (!res.ok) throw new Error("create failed");
    expect(reg.get(res.room.id)?.id).toBe(res.room.id);
    expect(reg.get("0123456789abcdef")).toBeUndefined();
    expect(reg.get("NOT-A-ROOM-ID!!")).toBeUndefined();
    expect(reg.get("ABCDEF0123456789")).toBeUndefined(); // uppercase
    expect(reg.get("c-0123456789abcdef")).toBeUndefined(); // legacy prefix
    expect(reg.get("0123456789abcde")).toBeUndefined(); // 15 chars
  });
});

describe("isRoomId (from @amphi/shared)", () => {
  it("accepts lowercase 16-hex only", () => {
    expect(isRoomId("0123456789abcdef")).toBe(true);
    expect(isRoomId("ffffffffffffffff")).toBe(true);
    expect(isRoomId("")).toBe(false);
    expect(isRoomId("0123456789abcde")).toBe(false);
    expect(isRoomId("0123456789abcdef0")).toBe(false);
    expect(isRoomId("0123456789ABCDEF")).toBe(false);
  });
});

describe("POST /api/rooms", () => {
  it("creates a room: 201, location header, slim body", async () => {
    const app = await buildApp();
    const res = await app.inject({ method: "POST", url: "/api/rooms" });

    expect(res.statusCode).toBe(201);
    expect(res.headers["location"]).toMatch(/^\/r\/[0-9a-f]{16}$/);
    const body = res.json();
    expect(body.id).toMatch(ROOM_ID_PATTERN);
    expect(Number.isFinite(body.createdAt)).toBe(true);
    expect(body.ttlMs).toBe(ROOM_TTL_MS);
    expect(body.peerCount).toBe(0);

    await app.close();
  });

  it("answers 503 when the room cap is reached", async () => {
    const app = await buildApp({ maxRooms: 1 });
    expect(
      (await app.inject({ method: "POST", url: "/api/rooms" })).statusCode,
    ).toBe(201);
    const res = await app.inject({ method: "POST", url: "/api/rooms" });
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toBe("room capacity reached");

    await app.close();
  });
});

describe("GET /api/rooms/:id", () => {
  it("returns the slim view of an existing room", async () => {
    const app = await buildApp();
    const created = (
      await app.inject({ method: "POST", url: "/api/rooms" })
    ).json();
    const res = await app.inject({
      method: "GET",
      url: `/api/rooms/${created.id}`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(created.id);

    await app.close();
  });

  it("404s malformed and unknown ids alike", async () => {
    const app = await buildApp();
    for (const id of ["nope", "c-0123456789abcdef", "0123456789abcdef"]) {
      const res = await app.inject({ method: "GET", url: `/api/rooms/${id}` });
      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe("room not found");
    }

    await app.close();
  });
});

describe("registry isolation", () => {
  it("separate app instances never share rooms", async () => {
    const app1 = await buildApp();
    const app2 = await buildApp();
    const created = (
      await app1.inject({ method: "POST", url: "/api/rooms" })
    ).json();
    const res = await app2.inject({
      method: "GET",
      url: `/api/rooms/${created.id}`,
    });
    expect(res.statusCode).toBe(404);

    await app1.close();
    await app2.close();
  });
});
