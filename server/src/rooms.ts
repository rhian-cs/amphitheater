import { randomBytes } from "node:crypto";
import {
  isRoomId,
  MAX_PEERS_PER_ROOM,
  MAX_ROOMS,
  ROOM_ID_BYTES,
  ROOM_TTL_MS,
  type PeerId,
} from "@amphi/shared";
import type { WebSocket } from "ws";

/** Peer id entropy: same 16-hex shape as room ids, scoped to one room. */
const PEER_ID_BYTES = 8;

/** A peer is its socket: membership and fan-out share one source of truth. */
export type RoomPeer = { id: PeerId; socket: WebSocket };

/** Server-side room state. */
export type Room = {
  id: string;
  createdAt: number;
  ttlMs: number;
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
  /** Injectable clock for fake-timer tests (task 2c TTL). */
  now?: () => number;
};

export function createRegistry(opts: RegistryOptions = {}) {
  const maxRooms = opts.maxRooms ?? MAX_ROOMS;
  const maxPeers = opts.maxPeers ?? MAX_PEERS_PER_ROOM;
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

      const room: Room = { id, createdAt: now(), ttlMs, peers: new Map() };

      rooms.set(id, room);
      return { ok: true, room };
    },

    /** Well-formed-but-unknown and malformed ids are both `undefined`. */
    get(id: string): Room | undefined {
      if (!isRoomId(id)) return undefined;

      return rooms.get(id);
    },

    /** Registers a peer (and its socket) in a room, honoring the peer cap. */
    addPeer(roomId: string, socket: WebSocket): AddPeerResult {
      const room = rooms.get(roomId);

      if (!room) return { ok: false, reason: "room_not_found" };
      if (room.peers.size >= maxPeers) {
        return { ok: false, reason: "room_full" };
      }

      let id: PeerId;
      do {
        id = randomBytes(PEER_ID_BYTES).toString("hex");
      } while (room.peers.has(id));

      const peer: RoomPeer = { id, socket };
      room.peers.set(id, peer);

      return { ok: true, peer, peerCount: room.peers.size };
    },

    /** True iff the peer was in the room (idempotent for double-close races). */
    removePeer(roomId: string, peerId: PeerId): boolean {
      return rooms.get(roomId)?.peers.delete(peerId) ?? false;
    },

    /** All peers of a room; empty for unknown rooms. */
    listPeers(roomId: string): RoomPeer[] {
      const room = rooms.get(roomId);

      if (!room) return [];

      return [...room.peers.values()];
    },

    get size(): number {
      return rooms.size;
    },
  };
}

export type RoomRegistry = ReturnType<typeof createRegistry>;
