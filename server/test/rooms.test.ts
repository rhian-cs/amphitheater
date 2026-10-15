import { isRoomId, ROOM_ID_PATTERN, ROOM_TTL_MS } from "@amphi/shared/rooms";
import { describe, expect, it, vi } from "vitest";
import type { WebSocket } from "ws";
import { bootstrapAdmin, buildTestApp } from "./helpers.js";
import { createRegistry } from "../src/rooms.js";

/** The registry only stores and forwards sockets — never calls them. */
function stubSocket(): WebSocket {
  return {} as unknown as WebSocket;
}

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

describe("isRoomId (from @amphi/shared/rooms)", () => {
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
    const { app } = await buildTestApp();
    const cookie = await bootstrapAdmin(app);
    const res = await app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie },
    });

    expect(res.statusCode).toBe(201);
    expect(res.headers["location"]).toMatch(/^\/r\/[0-9a-f]{16}$/);
    const body = res.json();
    expect(body.id).toMatch(ROOM_ID_PATTERN);
    expect(Number.isFinite(body.createdAt)).toBe(true);
    expect(body.ttlMs).toBe(ROOM_TTL_MS);
    expect(body.peerCount).toBe(0);

    await app.close();
  });

  it("401s anonymous room creation (3d gate)", async () => {
    const { app } = await buildTestApp();
    const res = await app.inject({ method: "POST", url: "/api/rooms" });

    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe("sign in to create rooms");

    await app.close();
  });

  it("answers 503 when the room cap is reached", async () => {
    const { app } = await buildTestApp({ maxRooms: 1 });
    const cookie = await bootstrapAdmin(app);

    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/rooms",
          headers: { cookie },
        })
      ).statusCode,
    ).toBe(201);
    const res = await app.inject({
      method: "POST",
      url: "/api/rooms",
      headers: { cookie },
    });
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toBe("room capacity reached");

    await app.close();
  });
});

describe("GET /api/rooms/:id", () => {
  it("returns the slim view of an existing room", async () => {
    const { app } = await buildTestApp();
    const cookie = await bootstrapAdmin(app);
    const created = (
      await app.inject({ method: "POST", url: "/api/rooms", headers: { cookie } })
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
    const { app } = await buildTestApp();
    for (const id of ["nope", "c-0123456789abcdef", "0123456789abcdef"]) {
      const res = await app.inject({ method: "GET", url: `/api/rooms/${id}` });
      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe("room not found");
    }

    await app.close();
  });

  it("404s a room once the reaper takes it", async () => {
    const clock = { now: 1_000 };
    const { app } = await buildTestApp({
      ttlMs: 100,
      reapIntervalMs: 20,
      now: () => clock.now,
    });
    const cookie = await bootstrapAdmin(app);
    const roomId = (
      await app.inject({
        method: "POST",
        url: "/api/rooms",
        headers: { cookie },
      })
    ).json().id;

    clock.now = 2_000; // everything expired

    // Real interval fires within a few sweeps; poll generously.
    const deadline = Date.now() + 2_000;
    let statusCode = 0;

    while (Date.now() < deadline) {
      statusCode = (
        await app.inject({ method: "GET", url: `/api/rooms/${roomId}` })
      ).statusCode;

      if (statusCode === 404) break;

      await new Promise((resolve) => setTimeout(resolve, 20));
    }

    expect(statusCode).toBe(404);

    await app.close();
  });
});

describe("room TTL reaping (2c-3)", () => {
  it("reaps an empty room only once expiresAt passes", () => {
    let fakeNow = 1_000;
    const reg = createRegistry({ ttlMs: 100, now: () => fakeNow });
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    fakeNow = 1_099;
    expect(reg.reap()).toEqual([]);
    expect(reg.size).toBe(1);

    fakeNow = 1_100;
    expect(reg.reap().map((room) => room.id)).toEqual([created.room.id]);
    expect(reg.get(created.room.id)).toBeUndefined();
  });

  it("never reaps an occupied room, even past expiry", () => {
    let fakeNow = 0;
    const reg = createRegistry({ ttlMs: 100, now: () => fakeNow });
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    reg.addPeer(created.room.id, stubSocket(), "quiet-falcon", true);

    fakeNow = 1_000_000;
    expect(reg.reap()).toEqual([]);
    expect(reg.size).toBe(1);
  });

  it("re-arms the TTL when the last peer leaves", () => {
    let fakeNow = 0;
    const reg = createRegistry({ ttlMs: 100, now: () => fakeNow });
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    const added = reg.addPeer(created.room.id, stubSocket(), "quiet-falcon", true);
    if (!added.ok) throw new Error("addPeer failed");

    fakeNow = 50;
    reg.removePeer(created.room.id, added.peer.id);

    fakeNow = 149; // one tick before the re-armed expiry
    expect(reg.reap()).toEqual([]);

    fakeNow = 150;
    expect(reg.reap()).toHaveLength(1);
  });

  it("reports reaped rooms through onReap", () => {
    let fakeNow = 0;
    const reapedIds: string[] = [];
    const reg = createRegistry({
      ttlMs: 10,
      now: () => fakeNow,
      onReap: (room) => reapedIds.push(room.id),
    });
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    fakeNow = 10;
    reg.reap();

    expect(reapedIds).toEqual([created.room.id]);
  });

  it("reaps on the background interval (fake timers)", () => {
    vi.useFakeTimers();

    try {
      vi.setSystemTime(1_000);
      const reg = createRegistry({ ttlMs: 100, reapIntervalMs: 1_000 });
      const created = reg.create();
      if (!created.ok) throw new Error("create failed");

      vi.setSystemTime(1_100);
      vi.advanceTimersByTime(1_000);

      expect(reg.get(created.room.id)).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("registry isolation", () => {
  it("separate app instances never share rooms", async () => {
    const first = await buildTestApp();
    const second = await buildTestApp();
    const cookie = await bootstrapAdmin(first.app);
    const created = (
      await first.app.inject({
        method: "POST",
        url: "/api/rooms",
        headers: { cookie },
      })
    ).json();
    const res = await second.app.inject({
      method: "GET",
      url: `/api/rooms/${created.id}`,
    });
    expect(res.statusCode).toBe(404);

    await first.app.close();
    await second.app.close();
  });
});

describe("registry renamePeer (unit, 2d)", () => {
  it("adopts the new name where listPeers can see it", () => {
    const reg = createRegistry();
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    const added = reg.addPeer(created.room.id, stubSocket(), "amber-otter", true);
    if (!added.ok) throw new Error("addPeer failed");

    const renamed = reg.renamePeer(
      created.room.id,
      added.peer.id,
      "swift-heron",
    );

    expect(renamed).toBe(true);
    expect(reg.listPeers(created.room.id)).toEqual([
      {
        id: added.peer.id,
        displayName: "swift-heron",
        isVisitor: true,
        socket: stubSocket(),
      },
    ]);
  });

  it("returns false for unknown peers and rooms", () => {
    const reg = createRegistry();
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    expect(reg.renamePeer(created.room.id, "0000000000000000", "x")).toBe(
      false,
    );
    expect(reg.renamePeer("ffffffffffffffff", "0000000000000000", "x")).toBe(
      false,
    );
  });
});
