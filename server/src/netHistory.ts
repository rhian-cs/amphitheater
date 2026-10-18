import {
  and,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
} from "drizzle-orm";
import type { NodeSQLiteDatabase } from "drizzle-orm/node-sqlite";
import {
  networkSample,
  roomSession,
} from "./db/metricsSchema.js";
import type { Media } from "./media/index.js";
import type { RoomRegistry } from "./rooms.js";
import type {
  AdminNetworkHistory,
  AdminNetworkPoint,
  AdminNetworkRoomSession,
} from "@amphi/shared/admin";

/** Sampler cadence: 10 s per-room rows — fine enough for "which room
 *  was moving bytes at 15:00", coarse enough to stay tiny in SQLite. */
const SAMPLE_MS = 10_000;

/** History horizon: provider overage emails arrive days late. */
const RETENTION_MS = 14 * 24 * 3600 * 1000;

/** Chart bucket ceiling: downsampling target per request. */
const MAX_POINTS = 480;

/** Retention re-prune cadence (also pruned at boot). */
const PRUNE_MS = 24 * 3600 * 1000;

export type NetworkWindow = "1h" | "24h" | "7d" | "all";

export const WINDOW_MS: Record<Exclude<NetworkWindow, "all">, number> = {
  "1h": 3600 * 1000,
  "24h": 24 * 3600 * 1000,
  "7d": 7 * 24 * 3600 * 1000,
};

/** The span an "all" query covers when nothing was sampled yet. */
const ALL_EMPTY_SPAN_MS = WINDOW_MS["24h"];

/** A transport's cumulative counters at the last tick — the diff
 *  baseline. Keyed by transport id (globally unique). */
type CounterSnapshot = { received: number; sent: number };

/** Per-room accumulation during one tick. */
type TickRoom = { inBytes: number; outBytes: number; peers: number };

export type NetHistoryOptions = {
  db: NodeSQLiteDatabase<Record<string, never>>;
  media: Pick<Media, "forEachTransport">;
  rooms: Pick<RoomRegistry, "listRooms">;
  sampleMs?: number;
  retentionMs?: number;
  now?: () => number;
};

/**
 * Per-room network history (phase 2): samples every room's transport
 * counters on a fixed tick, persists per-room byte deltas + occupancy
 * to the metrics database, and answers windowed queries for the pane. The
 * forensic use case shapes everything — "provider says too much
 * traffic; which rooms, when, how much?" — so the data survives
 * restarts (rows in the same amphi.db as the accounts) and room
 * lifetimes are recorded even when a room moves zero bytes.
 *
 * Direction is the provider bill's: IN = bytes received on send
 * transports (sharers' uplinks), OUT = bytes sent on recv transports
 * (fan-out to viewers — the side that trips alerts). Counters are
 * mediasoup's cumulative per-transport totals; we diff between ticks,
 * so rates are exact over the tick window.
 */
export function createNetHistory(opts: NetHistoryOptions) {
  const { db, media, rooms } = opts;
  const sampleMs = opts.sampleMs ?? SAMPLE_MS;
  const retentionMs = opts.retentionMs ?? RETENTION_MS;
  const now = opts.now ?? Date.now;

  const baselines = new Map<string, CounterSnapshot>();

  function roomCreated(roomId: string): void {
    db.insert(roomSession)
      .values({ roomId, startedAt: now(), endedAt: null })
      .onConflictDoUpdate({
        target: roomSession.roomId,
        set: { startedAt: now(), endedAt: null },
      })
      .run();
  }

  function roomEnded(roomId: string): void {
    db.update(roomSession)
      .set({ endedAt: now() })
      .where(and(eq(roomSession.roomId, roomId), isNull(roomSession.endedAt)))
      .run();
  }

  /** Crash recovery: sessions still "live" at boot belong to the dead
   *  process. End each at its last sample — or boot, for a room that
   *  never moved a byte — so the pane never shows ghosts. Rooms the
   *  registry restored (ROOM1) are NOT orphans: same logical room,
   *  same session row — it stays open. */
  function recoverOrphanedSessions(): void {
    // Read at recovery time, not construction: the wiring restores
    // rooms into the registry before calling start().
    const restored = new Set(rooms.listRooms().map((room) => room.id));

    const orphans = db
      .select({ roomId: roomSession.roomId })
      .from(roomSession)
      .where(isNull(roomSession.endedAt))
      .all();

    for (const { roomId } of orphans) {
      if (restored.has(roomId)) continue;

      const last = db
        .select({ t: networkSample.t })
        .from(networkSample)
        .where(eq(networkSample.roomId, roomId))
        .orderBy(desc(networkSample.t))
        .limit(1)
        .all();

      db.update(roomSession)
        .set({ endedAt: last[0]?.t ?? now() })
        .where(and(eq(roomSession.roomId, roomId), isNull(roomSession.endedAt)))
        .run();
    }
  }

  function prune(): void {
    const cutoff = now() - retentionMs;

    db.delete(networkSample).where(lt(networkSample.t, cutoff)).run();
    db.delete(roomSession)
      .where(and(isNotNull(roomSession.endedAt), lt(roomSession.endedAt, cutoff)))
      .run();
  }

  /** One sampling tick: walk live transports, diff counters, persist
   *  one row per room that is occupied or has media state. */
  async function tick(): Promise<void> {
    const peerCounts = new Map(
      rooms.listRooms().map((room) => [room.id, room.peerCount]),
    );

    const deltas = new Map<string, TickRoom>();

    const roomTick = (roomId: string): TickRoom => {
      let entry = deltas.get(roomId);

      if (!entry) {
        entry = { inBytes: 0, outBytes: 0, peers: peerCounts.get(roomId) ?? 0 };
        deltas.set(roomId, entry);
      }

      return entry;
    };

    // Snapshot the walk synchronously: a peer leaving mid-tick must
    // not mutate the maps under the awaited stats reads.
    const live: {
      roomId: string;
      transportId: string;
      direction: "send" | "recv";
      getStats: () => Promise<
        { bytesReceived: number; bytesSent: number }[] | undefined
      >;
    }[] = [];

    media.forEachTransport((roomId, _peerId, entry) => {
      live.push({
        roomId,
        transportId: entry.transport.id,
        direction: entry.direction,
        getStats: entry.transport.getStats.bind(entry.transport) as () => Promise<
          { bytesReceived: number; bytesSent: number }[] | undefined
        >,
      });
    });

    const seen = new Set<string>();

    for (const item of live) {
      let counters: CounterSnapshot;

      try {
        const [stats] = (await item.getStats()) ?? [];

        if (!stats) continue;

        counters = { received: stats.bytesReceived, sent: stats.bytesSent };
      } catch {
        // Transport closed between walk and read: its counters die
        // with it; the next tick re-baselines whatever replaced it.
        continue;
      }

      const baseline = baselines.get(item.transportId);
      const tickRoom = roomTick(item.roomId);

      if (baseline) {
        const received = Math.max(0, counters.received - baseline.received);
        const sent = Math.max(0, counters.sent - baseline.sent);

        if (item.direction === "send") {
          tickRoom.inBytes += received; // sharer uplink = incoming
        } else {
          tickRoom.outBytes += sent; // viewer fan-out = outgoing
        }
      }

      baselines.set(item.transportId, counters);
      seen.add(item.transportId);
    }

    for (const id of baselines.keys()) {
      if (!seen.has(id)) baselines.delete(id);
    }

    // Occupied rooms without transports still get a row: occupancy is
    // half the forensic answer, and zero-byte rooms are how you prove
    // the app was NOT the one moving traffic.
    for (const [roomId, peers] of peerCounts) {
      if (peers > 0) roomTick(roomId);
    }

    const t = now();

    for (const [roomId, { inBytes, outBytes, peers }] of deltas) {
      db.insert(networkSample)
        .values({ t, roomId, inBytes, outBytes, peers })
        .onConflictDoUpdate({
          target: [networkSample.t, networkSample.roomId],
          set: { inBytes, outBytes, peers },
        })
        .run();
    }
  }

  let timer: ReturnType<typeof setInterval> | null = null;
  let pruner: ReturnType<typeof setInterval> | null = null;

  function start(): void {
    recoverOrphanedSessions();
    prune();

    timer = setInterval(() => void tick(), sampleMs);
    timer.unref();

    pruner = setInterval(prune, PRUNE_MS);
    pruner.unref();
  }

  function stop(): void {
    if (timer !== null) clearInterval(timer);
    if (pruner !== null) clearInterval(pruner);

    timer = null;
    pruner = null;
  }

  /** Graceful shutdown: live sessions end now, not at next boot. */
  function close(): void {
    stop();

    db.update(roomSession)
      .set({ endedAt: now() })
      .where(isNull(roomSession.endedAt))
      .run();
  }

  /** The windowed view the pane renders: fixed-length buckets (idle
   *  included — zero is data) + sessions overlapping the window.
   *  "all" spans from the earliest evidence in the store (retention
   *  bounds it in practice) instead of a fixed lookback. */
  function read(window: NetworkWindow): AdminNetworkHistory {
    const toMs = now();
    const earliest = window === "all" ? earliestStored() : null;
    // Empty store: a sane 24 h span of nothing rather than a span of 0.
    // (The cast holds by construction: earliest is null only when
    // window !== "all".)
    const fromMs =
      earliest !== null
        ? earliest === Infinity
          ? toMs - ALL_EMPTY_SPAN_MS
          : earliest
        : toMs - WINDOW_MS[window as "1h" | "24h" | "7d"];

    const spanMs = Math.max(1, toMs - fromMs);
    const bucketMs = Math.max(sampleMs, Math.ceil(spanMs / MAX_POINTS));
    const bucketCount = Math.ceil(spanMs / bucketMs);

    const rows = db
      .select()
      .from(networkSample)
      .where(and(gte(networkSample.t, fromMs), lte(networkSample.t, toMs)))
      .all();

    // Buckets sum bytes across rooms; occupancy is summed per tick
    // (rooms sample at the same t), then the bucket reports the
    // busiest tick — "most people in the app at once in this bucket".
    const byteBuckets = Array.from({ length: bucketCount }, () => ({
      inBytes: 0,
      outBytes: 0,
    }));
    const tickPeers = Array.from({ length: bucketCount }, () => new Map<number, number>());

    const perRoom = new Map<string, AdminNetworkRoomSession>();

    for (const row of rows) {
      const index = Math.min(
        bucketCount - 1,
        Math.floor((row.t - fromMs) / bucketMs),
      );

      const bytes = byteBuckets[index]!;
      const peers = tickPeers[index]!;

      bytes.inBytes += row.inBytes;
      bytes.outBytes += row.outBytes;
      peers.set(row.t, (peers.get(row.t) ?? 0) + row.peers);

      const session = perRoom.get(row.roomId) ?? {
        id: row.roomId,
        startedAt: row.t,
        endedAt: row.t,
        inBytes: 0,
        outBytes: 0,
        peakPeers: 0,
      };

      session.inBytes += row.inBytes;
      session.outBytes += row.outBytes;
      session.peakPeers = Math.max(session.peakPeers ?? 0, row.peers);
      session.startedAt = Math.min(session.startedAt ?? row.t, row.t);
      session.endedAt = Math.max(session.endedAt ?? row.t, row.t);

      perRoom.set(row.roomId, session);
    }

    // Lifetimes come from room_session, not samples — a room that
    // lived but never moved bytes still appears.
    const sessions = db
      .select()
      .from(roomSession)
      .where(
        and(
          lte(roomSession.startedAt, toMs),
          or(
            isNull(roomSession.endedAt),
            gte(roomSession.endedAt, fromMs),
          ),
        ),
      )
      .all();

    for (const row of sessions) {
      const fromSamples = perRoom.get(row.roomId);

      perRoom.set(row.roomId, {
        id: row.roomId,
        startedAt: Math.min(fromSamples?.startedAt ?? Infinity, row.startedAt),
        endedAt: row.endedAt,
        inBytes: fromSamples?.inBytes ?? 0,
        outBytes: fromSamples?.outBytes ?? 0,
        peakPeers: fromSamples?.peakPeers ?? 0,
      });
    }

    const points: AdminNetworkPoint[] = bucketsToPoints();

    const roomsList = [...perRoom.values()].sort((a, b) => {
      const isALive = a.endedAt == null;
      const isBLive = b.endedAt == null;

      if (isALive !== isBLive) return isALive ? -1 : 1;

      return b.inBytes + b.outBytes - (a.inBytes + a.outBytes);
    });

    return { window, fromMs, toMs, bucketMs, points, rooms: roomsList };

    /** Earliest sample or session start still in the store. */
    function earliestStored(): number {
      const firstSample = db
        .select({ t: networkSample.t })
        .from(networkSample)
        .orderBy(networkSample.t)
        .limit(1)
        .all()[0]?.t;

      const firstSession = db
        .select({ startedAt: roomSession.startedAt })
        .from(roomSession)
        .orderBy(roomSession.startedAt)
        .limit(1)
        .all()[0]?.startedAt;

      return Math.min(firstSample ?? Infinity, firstSession ?? Infinity);
    }

    function bucketsToPoints(): AdminNetworkPoint[] {
      return byteBuckets.map((bytes, index) => ({
        t: fromMs + index * bucketMs,
        inBytes: bytes.inBytes,
        outBytes: bytes.outBytes,
        peers: Math.max(0, ...(tickPeers[index]?.values() ?? [])),
      }));
    }
  }

  return {
    start,
    stop,
    close,
    roomCreated,
    roomEnded,
    read,

    /** Exposed for tests: one tick on demand. */
    tick,
  };
}

export type NetHistory = ReturnType<typeof createNetHistory>;
