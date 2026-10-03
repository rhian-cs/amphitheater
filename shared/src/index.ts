/**
 * The wire protocol and constants shared by client, server, and desktop.
 * The only package other packages may import (AGENTS.md rule 3).
 * Grows with task 2a (room message types).
 */

/**
 * Version of the ws room protocol. The server sends it in `welcome`
 * (task 2c); a mismatch gets a clean "upgrade your client" error instead
 * of a mystery failure. Bump on any breaking protocol change.
 */
export const PROTOCOL_VERSION = 1;

/** GET /api/health — instance identity used by the desktop handshake. */
export type HealthResponse = {
  ok: true;
  /** Product name of the instance ("amphitheater"). */
  name: string;
  /** Server version (semver-ish string; informational). */
  version: string;
  uptimeSec: number;
};
