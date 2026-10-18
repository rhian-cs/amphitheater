import { randomBytes } from "node:crypto";
import { type PeerId } from "@amphi/shared/protocol";
import {
  isRoomId,
  MAX_PEERS_PER_ROOM,
  MAX_ROOMS,
  ROOM_ID_BYTES,
  ROOM_TTL_MS,
} from "@amphi/shared/rooms";
import type { WebSocket } from "ws";
import type { RoomStore, StoredRoom } from "./db/roomStore.js";

/** Peer id entropy: same 16-hex shape as room ids, scoped to one room. */
const PEER_ID_BYTES = 8;

/** Reaper sweep cadence — coarse by design; rooms live for an hour. */
const REAP_INTERVAL_MS = 30_000;

/** A peer is its socket: membership and fan-out share one source of truth.
 * `isVisitor` (audit L3) is stamped at join from a verified session
 * token and never changes — the roster's badge draws from it. */
export type RoomPeer = {
  id: PeerId;
  displayName: string;
  isVisitor: boolean;
  socket: WebSocket;
};

/** Server-side room state. */
export type Room = {
  id: string;
  createdAt: number;
  ttlMs: number;
  /** Re-armed every time the room empties; the reaper only takes empty rooms. */
  expiresAt: number;
  peers: Map<PeerId, RoomPeer>;
};

export type CreateResult =
  { ok: true; room: Room } | { ok: false; reason: "max_rooms" };

export type AddPeerResult =
  | { ok: true; peer: RoomPeer; peerCount: number }
  | { ok: false; reason: "room_not_found" | "room_full" };

/** Restore report for the wiring layer's logging hook. */
export type RestoreSummary = {
  adopted: string[];
  reArmed: string[];
  dropped: string[];
};

export type RegistryOptions = {
  maxRooms?: number;
  maxPeers?: number;
  ttlMs?: number;
  /** How often the background reaper sweeps (tests shrink it). */
  reapIntervalMs?: number;
  /** Called once per created room — the wiring layer's logging hook. */
  onCreate?: (room: Room) => void;
  /** Called once per reaped room — the wiring layer's logging hook. */
  onReap?: (room: Room) => void;
  /** ROOM1 write-through mirror; unset = in-memory only (unit tests). */
  store?: RoomStore;
  /** ROOM1 rows restored from the store at construction. */
  initialRooms?: readonly StoredRoom[];
  /** Called once after initialRooms are adopted — the logging hook. */
  onRestore?: (summary: RestoreSummary) => void;
  /** Injectable clock for fake-timer tests. */
  now?: () => number;
};

/** Mints collision-checked lowercase hex ids (rooms and peers share
 * the shape, not the namespace — callers pass the membership test). */
function mintHexId(bytes: number, isTaken: (id: string) => boolean): string {
  let id: string;

  do {
    id = randomBytes(bytes).toString("hex");
  } while (isTaken(id));

  return id;
}

/** A persisted row as live room state — peers always start empty
 * (rosters are never restored; clients rejoin and re-announce). */
function roomFromRow(row: StoredRoom, expiresAt: number): Room {
  return {
    id: row.id,
    createdAt: row.createdAt,
    ttlMs: row.ttlMs,
    expiresAt,
    peers: new Map(),
  };
}

export function createRegistry(opts: RegistryOptions = {}) {
  const maxRooms = opts.maxRooms ?? MAX_ROOMS;
  const maxPeers = opts.maxPeers ?? MAX_PEERS_PER_ROOM;
  const ttlMs = opts.ttlMs ?? ROOM_TTL_MS;
  const reapIntervalMs = opts.reapIntervalMs ?? REAP_INTERVAL_MS;
  const onCreate = opts.onCreate;
  const onReap = opts.onReap;
  const onRestore = opts.onRestore;
  const store = opts.store;
  const now = opts.now ?? Date.now;
  const rooms = new Map<string, Room>();

  /** ROOM1 write-through: mirror one room-state change to the store.
   * The occupancy flag travels with every write because it IS the
   * restore decision (see restorePersisted). */
  function mirror(room: Room, occupied: boolean): void {
    store?.upsert({
      id: room.id,
      createdAt: room.createdAt,
      ttlMs: room.ttlMs,
      expiresAt: room.expiresAt,
      occupied,
    });
  }

  /** ROOM1: adopt persisted rooms before anything else runs.
   *
   * Occupied rows mean the process died mid-room — their expiresAt is
   * stale by definition (occupied rooms are never reaped, so it stopped
   * re-arming), so restore treats them as freshly emptied: a full
   * fresh TTL window, never an instant reap on the room the deploy was
   * supposed to spare. Empty rows keep their stored expiry — a restart
   * must never extend an empty room's life. */
  function restorePersisted(): RestoreSummary {
    const summary: RestoreSummary = { adopted: [], reArmed: [], dropped: [] };
    const bootTime = now();

    for (const row of opts.initialRooms ?? []) {
      if (!isRoomId(row.id)) {
        // A hand-edited database's garbage; loud via onRestore, not
        // adopted (get() would refuse the id anyway).
        store?.remove(row.id);
        summary.dropped.push(row.id);
        continue;
      }

      if (row.occupied) {
        const room = roomFromRow(row, bootTime + row.ttlMs);
        rooms.set(row.id, room);
        mirror(room, false); // persist the fresh window it now has
        summary.reArmed.push(row.id);
      } else if (bootTime < row.expiresAt) {
        rooms.set(row.id, roomFromRow(row, row.expiresAt));
        summary.adopted.push(row.id);
      } else {
        // Expired while the process was down — gone for good, not a
        // zombie the first sweep would eat anyway.
        store?.remove(row.id);
        summary.dropped.push(row.id);
      }
    }

    return summary;
  }

  /** Deletes expired empty rooms; returns what it took. */
  function reapExpired(): Room[] {
    const reaped: Room[] = [];
    const time = now();

    for (const room of rooms.values()) {
      // Occupied rooms are never taken, even past expiresAt — a late
      // joiner must outlive a stale expiry; leaving re-arms the clock.
      if (time < room.expiresAt || room.peers.size > 0) continue;

      rooms.delete(room.id);
      reaped.push(room);
    }

    for (const room of reaped) {
      store?.remove(room.id);
      onReap?.(room);
    }

    return reaped;
  }

  const summary = restorePersisted();
  if ((opts.initialRooms?.length ?? 0) > 0) onRestore?.(summary);

  // Background sweep: unref'd so tests and app shutdown never hang on it.
  const reaper = setInterval(reapExpired, reapIntervalMs);

  reaper.unref();

  return {
    /** Mints a fresh 16-hex id (collision-checked) and registers the room. */
    create(): CreateResult {
      if (rooms.size >= maxRooms) return { ok: false, reason: "max_rooms" };

      const id = mintHexId(ROOM_ID_BYTES, (id) => rooms.has(id));
      const room: Room = {
        id,
        createdAt: now(),
        ttlMs,
        expiresAt: now() + ttlMs,
        peers: new Map(),
      };

      rooms.set(id, room);
      mirror(room, false);
      onCreate?.(room);
      return { ok: true, room };
    },

    /** Well-formed-but-unknown and malformed ids are both `undefined`. */
    get(id: string): Room | undefined {
      if (!isRoomId(id)) return undefined;

      return rooms.get(id);
    },

    /** Registers a peer (and its socket) in a room, honoring the peer cap. */
    addPeer(
      roomId: string,
      socket: WebSocket,
      displayName: string,
      isVisitor: boolean,
    ): AddPeerResult {
      const room = rooms.get(roomId);

      if (!room) return { ok: false, reason: "room_not_found" };
      if (room.peers.size >= maxPeers) {
        return { ok: false, reason: "room_full" };
      }

      const id = mintHexId(PEER_ID_BYTES, (id) => room.peers.has(id));
      const peer: RoomPeer = { id, displayName, isVisitor, socket };
      room.peers.set(id, peer);

      // First peer flips the persisted occupancy — restore's only
      // re-arm trigger (an empty room's expiry already tells the truth).
      if (room.peers.size === 1) mirror(room, true);

      return { ok: true, peer, peerCount: room.peers.size };
    },

    /** Adopts a new display name; false if the peer isn't in the room. */
    renamePeer(roomId: string, peerId: PeerId, displayName: string): boolean {
      const room = rooms.get(roomId);
      const peer = room?.peers.get(peerId);

      if (!room || !peer) return false;

      peer.displayName = displayName;

      return true;
    },

    /** Snapshot for the admin pane (3e): creation, TTL, live occupancy. */
    listRooms(): { id: string; createdAt: number; expiresAt: number; peerCount: number }[] {
      return [...rooms.values()]
        .map(({ id, createdAt, expiresAt, peers }) => ({
          id,
          createdAt,
          expiresAt,
          peerCount: peers.size,
        }))
        .sort((a, b) => b.createdAt - a.createdAt);
    },

    /** True iff the peer was in the room (idempotent for double-close races). */
    removePeer(roomId: string, peerId: PeerId): boolean {
      const room = rooms.get(roomId);

      if (!room) return false;

      const wasInRoom = room.peers.delete(peerId);

      // Empty again → the TTL countdown restarts from now (concept: rooms
      // die an hour after the *last peer* leaves, not an hour after birth).
      if (wasInRoom && room.peers.size === 0) {
        room.expiresAt = now() + room.ttlMs;
        mirror(room, false);
      }

      return wasInRoom;
    },

    /** All peers of a room; empty for unknown rooms. */
    listPeers(roomId: string): RoomPeer[] {
      const room = rooms.get(roomId);

      if (!room) return [];

      return [...room.peers.values()];
    },

    /** Manual sweep — same as the background one; returns what it took. */
    reap(): Room[] {
      return reapExpired();
    },

    get size(): number {
      return rooms.size;
    },
  };
}

export type RoomRegistry = ReturnType<typeof createRegistry>;
