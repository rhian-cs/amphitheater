/**
 * Admin-pane API shapes (3e). Read-mostly views of server state plus
 * the one write path: admin-created accounts with a one-time password
 * that is shown exactly once at creation.
 */

/** One room in the admin pane: lifecycle + live occupancy. */
export type AdminRoomView = {
  id: string;
  createdAt: number;
  expiresAt: number;
  peerCount: number;
};

/** One account in the admin pane. */
export type AdminUserView = {
  id: string;
  username: string;
  role: string;
  createdAt: number;
  isBanned: boolean;
};

/** Response of POST /api/admin/users — the hand-off to copy now. */
export type CreateAccountResponse = {
  username: string;
  oneTimePassword: string;
};

/** Node-process vitals. Memory fields are bytes (9b, phase 1). */
export type AdminProcessVitals = {
  rssBytes: number;
  /** High-water peak (getrusage) — meters draw it as a tick. */
  maxRssBytes: number;
  /** % of one core over the last poll window; null = no window yet. */
  cpuPercent: number | null;
};

/** mediasoup worker vitals; the whole field is null while media idles. */
export type AdminWorkerVitals = {
  pid: number;
  /** Current resident bytes; null where /proc is unavailable. */
  rssBytes: number | null;
  maxRssBytes: number;
  cpuPercent: number | null;
};

/** Host memory; container fields exist only under a cgroup v2. */
export type AdminMemoryVitals = {
  totalBytes: number;
  freeBytes: number;
  containerCurrentBytes?: number;
  /** null = cgroup present but unlimited. */
  containerMaxBytes?: number | null;
};

/** GET /api/admin/vitals payload — phase 1: memory, CPU, uptime. */
export type AdminVitals = {
  now: number;
  startedAt: number;
  uptimeMs: number;
  process: AdminProcessVitals;
  worker: AdminWorkerVitals | null;
  memory: AdminMemoryVitals;
};

/** GET /api/admin/network — per-room traffic history (phase 2).
 *
 *  Direction is the provider bill's direction: "in" is what the
 *  server RECEIVES on sharers' send transports, "out" is what it
 *  SENDS to viewers' recv transports (the fan-out side). Points are
 *  server-side downsampled buckets — bytes per bucket, the client
 *  derives rates. */
export type AdminNetworkPoint = {
  /** Bucket start, epoch ms. */
  t: number;
  /** Summed over all rooms in the bucket. */
  inBytes: number;
  outBytes: number;
  /** Max room occupancy seen in the bucket. */
  peers: number;
};

export type AdminNetworkRoomSession = {
  id: string;
  startedAt: number;
  /** Null = still live. */
  endedAt: number | null;
  /** Bytes attributed within the queried window only. */
  inBytes: number;
  outBytes: number;
  peakPeers: number;
};

export type AdminNetworkHistory = {
  window: "1h" | "24h" | "7d" | "all";
  fromMs: number;
  toMs: number;
  bucketMs: number;
  /** Fixed-length: one entry per bucket, zeros included (idle is data). */
  points: AdminNetworkPoint[];
  /** Sessions overlapping the window, live first. */
  rooms: AdminNetworkRoomSession[];
};
