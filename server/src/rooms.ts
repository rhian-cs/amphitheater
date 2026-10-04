import { randomBytes } from "node:crypto";
import { isRoomId, MAX_ROOMS, ROOM_ID_BYTES, ROOM_TTL_MS } from "@amphi/shared";

/** Server-side room state. Peers arrive with the ws core (task 2c). */
export type Room = {
  id: string;
  createdAt: number;
  ttlMs: number;
};

export type CreateResult =
  { ok: true; room: Room } | { ok: false; reason: "max_rooms" };

export type RegistryOptions = {
  maxRooms?: number;
  ttlMs?: number;
  /** Injectable clock for fake-timer tests (task 2c TTL). */
  now?: () => number;
};

export function createRegistry(opts: RegistryOptions = {}) {
  const maxRooms = opts.maxRooms ?? MAX_ROOMS;
  const ttlMs = opts.ttlMs ?? ROOM_TTL_MS;
  const now = opts.now ?? Date.now;
  const rooms = new Map<string, Room>();

  return {
    /** Mints a fresh 16-hex id (collision-checked) and registers the room. */
    create(): CreateResult {
      if (rooms.size >= maxRooms) return { ok: false, reason: "max_rooms" };

      let id: string;
      do {
        id = randomBytes(ROOM_ID_BYTES).toString("hex");
      } while (rooms.has(id));

      const room: Room = { id, createdAt: now(), ttlMs };

      rooms.set(id, room);
      return { ok: true, room };
    },

    /** Well-formed-but-unknown and malformed ids are both `undefined`. */
    get(id: string): Room | undefined {
      if (!isRoomId(id)) return undefined;

      return rooms.get(id);
    },

    get size(): number {
      return rooms.size;
    },
  };
}

export type RoomRegistry = ReturnType<typeof createRegistry>;
