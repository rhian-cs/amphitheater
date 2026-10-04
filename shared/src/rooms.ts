/** Room REST surface: id format, resource caps, and the public view. */

/** Room ids: prefix-less 16-hex (64 random bits), minted by the server. */
export const ROOM_ID_LENGTH = 16;
export const ROOM_ID_BYTES = 8; // 16 hex chars = 64 random bits
export const ROOM_ID_PATTERN = /^[0-9a-f]{16}$/;

/** True iff `id` is a well-formed room id (lowercase 16-hex). */
export function isRoomId(id: string): boolean {
  return ROOM_ID_PATTERN.test(id);
}

/** Empty-room lifetime. Reaping started with the ws core (task 2c). */
export const ROOM_TTL_MS = 60 * 60 * 1000;

/** Resource caps (values carried over from the prototype). */
export const MAX_ROOMS = 50;
export const MAX_PEERS_PER_ROOM = 20;

/**
 * Slim, public view of a room — counts only, never names or client ids.
 * Returned by POST /api/rooms (201) and GET /api/rooms/:id.
 */
export type RoomView = {
  id: string;
  createdAt: number;
  ttlMs: number;
  peerCount: number;
};
