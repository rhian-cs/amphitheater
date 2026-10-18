import { isRoomId, ROOM_ID_PATTERN, ROOM_TTL_MS } from "@amphi/shared/rooms";
import { describe, expect, it, vi } from "vitest";
import type { WebSocket } from "ws";
import type { RoomStore, StoredRoom } from "../src/db/roomStore.js";
import { bootstrapAdmin, buildTestApp } from "./helpers.js";
import {
  createRegistry,
  type RegistryOptions,
} from "../src/rooms.js";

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
        socket: added.peer.socket,
        resumeToken: added.peer.resumeToken,
        disconnectedAt: null,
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

// --- ROOM1: write-through persistence + boot restore ---

/** Capturing fake: records every mirror call the registry makes. */
function recordingStore(): {
  store: RoomStore;
  upserts: StoredRoom[];
  removes: string[];
} {
  const upserts: StoredRoom[] = [];
  const removes: string[] = [];

  return {
    upserts,
    removes,
    store: {
      upsert: (row) => void upserts.push(row),
      remove: (id) => void removes.push(id),
      list: () => [],
    },
  };
}

/** A well-formed stored row, fields overridden per case. */
function storedRow(over: Partial<StoredRoom> = {}): StoredRoom {
  return {
    id: "aaaabbbbccccdddd",
    createdAt: 1_000,
    ttlMs: ROOM_TTL_MS,
    expiresAt: 1_000 + ROOM_TTL_MS,
    occupied: false,
    ...over,
  };
}

describe("registry write-through (ROOM1)", () => {
  it("mirrors the full lifecycle: create → occupy → empty → reap", () => {
    let t = 0;
    const { store, upserts, removes } = recordingStore();
    const reg = createRegistry({ store, ttlMs: 1_000, now: () => t });

    const created = reg.create();
    if (!created.ok) throw new Error("create failed");
    const id = created.room.id;

    expect(upserts.at(-1)).toMatchObject({ id, occupied: false });

    const added = reg.addPeer(id, stubSocket(), "amber-otter", true);
    if (!added.ok) throw new Error("addPeer failed");
    expect(upserts.at(-1)).toMatchObject({ id, occupied: true });

    // Second peer: occupancy already true, nothing new to mirror.
    const upsertsBefore = upserts.length;
    reg.addPeer(id, stubSocket(), "swift-heron", false);
    expect(upserts.length).toBe(upsertsBefore);

    reg.removePeer(id, added.peer.id); // room still occupied
    expect(upserts.length).toBe(upsertsBefore);

    reg.removePeer(id, "ffffffffffffffff"); // unknown peer: no write
    const lastPeer = reg.listPeers(id)[0];
    if (!lastPeer) throw new Error("peer missing");

    t = 2_000;
    reg.removePeer(id, lastPeer.id); // empties → TTL re-arm mirrored
    expect(upserts.at(-1)).toMatchObject({
      id,
      occupied: false,
      expiresAt: 3_000, // t + ttlMs at emptying
    });

    expect(reg.reap()).toEqual([]); // inside the new window
    t = 3_000;
    const reaped = reg.reap();
    expect(reaped.map((room) => room.id)).toEqual([id]);
    expect(removes).toEqual([id]);
  });

  it("never writes when no store is injected (pure unit mode)", () => {
    const reg = createRegistry({ ttlMs: 1_000, now: () => 0 });
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    expect(reg.size).toBe(1); // no throw, no store, no ceremony
  });
});

describe("registry restore (ROOM1)", () => {
  /** Fixed clock: adopt/re-arm math must not depend on the wall. */
  const BOOT = 9_000_000;

  function restored(
    rows: StoredRoom[],
    opts: Partial<RegistryOptions> = {},
  ) {
    const onCreate = vi.fn();
    const onRestore = vi.fn();
    const registry = createRegistry({
      now: () => BOOT,
      ...opts,
      initialRooms: rows,
      onCreate,
      onRestore,
    });
    return { registry, onCreate, onRestore };
  }

  it("re-arms occupied-at-shutdown rooms with a fresh TTL window", () => {
    const staleExpiry = BOOT - 5_000; // occupied rooms go stale by design
    const { registry, onCreate } = restored([
      storedRow({ occupied: true, expiresAt: staleExpiry }),
    ]);

    const room = registry.get("aaaabbbbccccdddd");
    expect(room?.expiresAt).toBe(BOOT + ROOM_TTL_MS);
    expect(registry.size).toBe(1);
    // Restored rooms are not creations — metrics sessions live on.
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("adopts live empty rooms with their stored expiry untouched", () => {
    const { registry } = restored([
      storedRow({ expiresAt: BOOT + 123_000 }),
    ]);

    expect(registry.get("aaaabbbbccccdddd")?.expiresAt).toBe(
      BOOT + 123_000,
    );
  });

  it("drops rows expired while the process was down", () => {
    const { store, removes } = recordingStore();
    const { registry } = restored(
      [storedRow({ expiresAt: BOOT - 1 })],
      { store },
    );

    expect(registry.get("aaaabbbbccccdddd")).toBeUndefined();
    expect(removes).toEqual(["aaaabbbbccccdddd"]);
  });

  it("drops malformed ids instead of adopting unreachable rooms", () => {
    const { store, removes } = recordingStore();
    const { registry } = restored(
      [storedRow({ id: "NOT-A-ROOM-ID" })],
      { store },
    );

    expect(registry.size).toBe(0);
    expect(removes).toEqual(["NOT-A-ROOM-ID"]);
  });

  it("reports through onRestore; silent when nothing to restore", () => {
    const rows = [
      storedRow({ id: "aaaabbbbccccdddd", occupied: true }),
      storedRow({ id: "bbbbccccddddeeee", expiresAt: BOOT + 60_000 }),
      storedRow({ id: "ccccddddeeeeffff", expiresAt: BOOT - 1 }),
    ];
    const { onRestore } = restored(rows);

    expect(onRestore).toHaveBeenCalledWith({
      reArmed: ["aaaabbbbccccdddd"],
      adopted: ["bbbbccccddddeeee"],
      dropped: ["ccccddddeeeeffff"],
    });

    const bare = restored([]);
    expect(bare.onRestore).not.toHaveBeenCalled();
  });

  it("adopts past maxRooms — the cap gates creation, not restores", () => {
    const { registry } = restored(
      [
        storedRow({ id: "aaaabbbbccccdddd", expiresAt: BOOT + 60_000 }),
        storedRow({ id: "bbbbccccddddeeee", expiresAt: BOOT + 60_000 }),
      ],
      { maxRooms: 1 },
    );

    expect(registry.size).toBe(2);
    expect(registry.create().ok).toBe(false); // cap holds for new mints
  });

  it("re-armed rooms reap on the fresh clock, not the stale one", () => {
    // Occupied row from long ago + ttl shorter than its age: the
    // fresh window must keep it alive past BOOT, then the sweep takes
    // it once the NEW expiry passes.
    let now = BOOT;
    const registry = createRegistry({
      now: () => now,
      ttlMs: ROOM_TTL_MS,
      reapIntervalMs: 1_000_000, // manual sweeps only
      initialRooms: [
        storedRow({ occupied: true, expiresAt: BOOT - ROOM_TTL_MS }),
      ],
    });

    now = BOOT + ROOM_TTL_MS - 1;
    expect(registry.reap()).toEqual([]); // alive inside the new window

    now = BOOT + ROOM_TTL_MS;
    const reaped = registry.reap();
    expect(reaped.map((room) => room.id)).toEqual(["aaaabbbbccccdddd"]);
  });
});

describe("registry grace + resume (unit, ROOM3)", () => {
  it("mints a resume token at join and detaches without forgetting", () => {
    const reg = createRegistry();
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    const socket = stubSocket();
    const added = reg.addPeer(created.room.id, socket, "amber-otter", true);
    if (!added.ok) throw new Error("addPeer failed");

    expect(added.peer.resumeToken).toMatch(/^[0-9a-f]{32}$/);
    expect(added.peer.disconnectedAt).toBeNull();

    // markDisconnected keeps the seat — socket null, timestamp stamped.
    expect(reg.markDisconnected(created.room.id, added.peer.id, socket)).toBe(true);

    const detached = reg.getPeer(created.room.id, added.peer.id);

    expect(detached?.socket).toBeNull();
    expect(typeof detached?.disconnectedAt).toBe("number");

    // A second detach of the same (now stale) socket is a no-op — the
    // close already happened, and the seat is not re-armed.
    expect(reg.markDisconnected(created.room.id, added.peer.id, socket)).toBe(false);
  });

  it("refuses to detach a seat a resume already re-attached", () => {
    const reg = createRegistry();
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    const oldSocket = stubSocket();
    const added = reg.addPeer(created.room.id, oldSocket, "amber-otter", true);
    if (!added.ok) throw new Error("addPeer failed");

    reg.markDisconnected(created.room.id, added.peer.id, oldSocket);

    const nextSocket = stubSocket();

    reg.reattach(created.room.id, added.peer.id, nextSocket);

    // The OLD socket's close event arrives late: it must not null the
    // NEW socket — that is the swap-race guard.
    expect(reg.markDisconnected(created.room.id, added.peer.id, oldSocket)).toBe(false);
    expect(reg.getPeer(created.room.id, added.peer.id)?.socket).toBe(nextSocket);
  });

  it("finds resumable seats by token — detached, this room, no other", () => {
    const reg = createRegistry();
    const roomA = reg.create();
    const roomB = reg.create();
    if (!roomA.ok || !roomB.ok) throw new Error("create failed");

    const attached = reg.addPeer(roomA.room.id, stubSocket(), "attached", true);
    const seat = reg.addPeer(roomA.room.id, stubSocket(), "detached", true);
    const otherRoom = reg.addPeer(roomB.room.id, stubSocket(), "elsewhere", true);
    if (!attached.ok || !seat.ok || !otherRoom.ok) throw new Error("addPeer failed");

    reg.markDisconnected(roomA.room.id, seat.peer.id, seat.peer.socket!);

    // The one true match.
    expect(reg.findResumable(roomA.room.id, seat.peer.resumeToken)?.id).toBe(seat.peer.id);
    // Attached peers' tokens never resume — a duplicate client gets a
    // fresh join, not a hijack of a live seat.
    expect(reg.findResumable(roomA.room.id, attached.peer.resumeToken)).toBeUndefined();
    // Wrong room, wrong token.
    expect(reg.findResumable(roomB.room.id, seat.peer.resumeToken)).toBeUndefined();
    expect(reg.findResumable(roomA.room.id, "deadbeef")).toBeUndefined();
  });

  it("reattach restores the seat and rotates the token once per use", () => {
    const reg = createRegistry();
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    const added = reg.addPeer(created.room.id, stubSocket(), "amber-otter", true);
    if (!added.ok) throw new Error("addPeer failed");

    const firstToken = added.peer.resumeToken;

    reg.markDisconnected(created.room.id, added.peer.id, added.peer.socket!);

    const fresh = stubSocket();
    const peer = reg.reattach(created.room.id, added.peer.id, fresh);

    expect(peer?.socket).toBe(fresh);
    expect(peer?.disconnectedAt).toBeNull();
    expect(peer?.resumeToken).toMatch(/^[0-9a-f]{32}$/);
    expect(peer?.resumeToken).not.toBe(firstToken); // one re-attach per token

    // The spent token no longer resumes; the new one does — after
    // another detach, since resume requires a detached seat.
    expect(reg.findResumable(created.room.id, firstToken)).toBeUndefined();
    reg.markDisconnected(created.room.id, added.peer.id, fresh);
    expect(reg.findResumable(created.room.id, peer!.resumeToken)?.id).toBe(added.peer.id);

    // Re-attaching a seat that is already attached is refused.
    reg.reattach(created.room.id, added.peer.id, stubSocket());
    expect(reg.reattach(created.room.id, added.peer.id, stubSocket())).toBeUndefined();
  });

  it("counts a detached peer as occupancy the reaper respects", () => {
    let now = 1_000;
    const reg = createRegistry({ now: () => now, ttlMs: 100, reapIntervalMs: 1e9 });
    const created = reg.create();
    if (!created.ok) throw new Error("create failed");

    const added = reg.addPeer(created.room.id, stubSocket(), "amber-otter", true);
    if (!added.ok) throw new Error("addPeer failed");

    reg.markDisconnected(created.room.id, added.peer.id, added.peer.socket!);

    // Past expiry with a grace-window peer still seated: occupied
    // rooms are never taken — the resume window must outlive the
    // stale expiry the seat froze in place.
    now += 500;
    expect(reg.reap()).toEqual([]);
    expect(reg.get(created.room.id)).toBeDefined();

    // The grace expiry's removePeer empties the room → the TTL clock
    // re-arms from NOW, not from the frozen expiry.
    reg.removePeer(created.room.id, added.peer.id);
    expect(reg.reap()).toEqual([]);

    now += 99;
    expect(reg.reap()).toEqual([]);
    now += 2;
    expect(reg.reap().map((room) => room.id)).toEqual([created.room.id]);
  });
});
