/** GET /api/health — instance identity used by the desktop handshake. */
export type HealthResponse = {
  ok: true;
  /** Product name of the instance ("amphitheater"). */
  name: string;
  /** Server version (semver-ish string; informational). */
  version: string;
  uptimeSec: number;
};
