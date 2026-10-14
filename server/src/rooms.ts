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
  /** Injectable clock for fake-timer tests. */
  now?: () => number;
};

export function createRegistry(opts: RegistryOptions = {}) {
  const maxRooms = opts.maxRooms ?? MAX_ROOMS;
  const maxPeers = opts.maxPeers ?? MAX_PEERS_PER_ROOM;
  const ttlMs = opts.ttlMs ?? ROOM_TTL_MS;
  const reapIntervalMs = opts.reapIntervalMs ?? REAP_INTERVAL_MS;
  const onCreate = opts.onCreate;
  const onReap = opts.onReap;
  const now = opts.now ?? Date.now;
  const rooms = new Map<string, Room>();

  // Background sweep: unref'd so tests and app shutdown never hang on it.
  const reaper = setInterval(reapExpired, reapIntervalMs);

  reaper.unref();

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
      onReap?.(room);
    }

    return reaped;
  }

  return {
    /** Mints a fresh 16-hex id (collision-checked) and registers the room. */
    create(): CreateResult {
      if (rooms.size >= maxRooms) return { ok: false, reason: "max_rooms" };

      let id: string;
      do {
        id = randomBytes(ROOM_ID_BYTES).toString("hex");
      } while (rooms.has(id));

      const room: Room = {
        id,
        createdAt: now(),
        ttlMs,
        expiresAt: now() + ttlMs,
        peers: new Map(),
      };

      rooms.set(id, room);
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

      let id: PeerId;
      do {
        id = randomBytes(PEER_ID_BYTES).toString("hex");
      } while (room.peers.has(id));

      const peer: RoomPeer = { id, displayName, isVisitor, socket };
      room.peers.set(id, peer);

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
