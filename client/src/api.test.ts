import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRoom,
  getRoom,
  RoomCapacityError,
  RoomNotFoundError,
} from "./api";

const view = {
  id: "0123456789abcdef",
  createdAt: 1,
  ttlMs: 60 * 60 * 1000,
  peerCount: 0,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createRoom", () => {
  it("POSTs /api/rooms and returns the room view", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(view), { status: 201 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const room = await createRoom();

    expect(room.id).toBe(view.id);
    expect(fetchMock).toHaveBeenCalledWith("/api/rooms", { method: "POST" });
  });

  it("surfaces a 503 as RoomCapacityError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "room capacity reached" }), {
            status: 503,
          }),
      ),
    );

    await expect(createRoom()).rejects.toBeInstanceOf(RoomCapacityError);
  });
});

describe("getRoom", () => {
  it("GETs /api/rooms/:id and returns the room view", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(view), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const room = await getRoom(view.id);

    expect(room.id).toBe(view.id);
    expect(fetchMock).toHaveBeenCalledWith("/api/rooms/0123456789abcdef");
  });

  it("surfaces a 404 as RoomNotFoundError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () => new Response('{"error":"room not found"}', { status: 404 }),
      ),
    );

    await expect(getRoom("0123456789abcdef")).rejects.toBeInstanceOf(
      RoomNotFoundError,
    );
  });
});
