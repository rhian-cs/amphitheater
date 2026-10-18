import { eq } from "drizzle-orm";
import type { Db } from "./connection.js";
import { room } from "./schema.js";

/** One persisted room row — everything ROOM1 saves about a room.
 * The registry maps between this and its live `Room` (which also
 * carries peers); `createdAt` is immutable after insert. */
export type StoredRoom = {
  id: string;
  createdAt: number;
  ttlMs: number;
  expiresAt: number;
  /** True while the room has peers (null-never: a fresh room is
   *  honestly `false`, so restore never mistakes never-joined for
   *  occupied-at-shutdown). */
  occupied: boolean;
};

/** Write failures are reported here, never thrown: persistence is
 *  best-effort — the in-memory registry stays the source of truth
 *  while the process runs. */
export type RoomStoreOptions = {
  onError?: (op: "upsert" | "remove", id: string, err: unknown) => void;
};

export type RoomStore = {
  /** Insert or refresh one room's row. Best-effort; never throws. */
  upsert(row: StoredRoom): void;
  /** Delete one room's row. Best-effort; never throws. */
  remove(id: string): void;
  /** All persisted rooms, oldest first. THROWS on a broken database —
   *  restore runs at boot, where a database that can't be read should
   *  stop the process rather than silently forget every room. */
  list(): StoredRoom[];
};

export function createRoomStore(
  db: Db,
  opts: RoomStoreOptions = {},
): RoomStore {
  const onError = opts.onError ?? (() => {});

  return {
    upsert(row) {
      try {
        db.insert(room)
          .values(row)
          .onConflictDoUpdate({
            target: room.id,
            // createdAt is identity, never a mutation target.
            set: {
              ttlMs: row.ttlMs,
              expiresAt: row.expiresAt,
              occupied: row.occupied,
            },
          })
          .run();
      } catch (err) {
        onError("upsert", row.id, err);
      }
    },

    remove(id) {
      try {
        db.delete(room).where(eq(room.id, id)).run();
      } catch (err) {
        onError("remove", id, err);
      }
    },

    list() {
      return db
        .select()
        .from(room)
        .orderBy(room.createdAt)
        .all()
        .map((row) => ({
          id: row.id,
          createdAt: row.createdAt,
          ttlMs: row.ttlMs,
          expiresAt: row.expiresAt,
          occupied: row.occupied,
        }));
    },
  };
}
