import { beforeEach, describe, expect, it } from "vitest";
import type { PeerId } from "@amphi/shared/protocol";
import { openMetricsDatabase, type Db } from "../src/db/connection.js";
import type { Media } from "../src/media/index.js";
import { createNetHistory } from "../src/netHistory.js";
import type { WebRtcTransport } from "mediasoup/types";

/**
 * Unit cover for the phase-2 recorder: counter diffing, direction
 * attribution, occupancy rows, session lifetimes (create, reap,
 * restart recovery, shutdown), retention, and the windowed read the
 * pane renders. The media/rooms collaborators are fakes with hand-
 * driven counters; the db is real (in-memory) — the persistence
 * contract is the thing under test.
 */

type FakeTransport = {
  id: string;
  direction: "send" | "recv";
  received: number;
  sent: number;
  room: string;
  getStats: () => Promise<
    { bytesReceived: number; bytesSent: number }[]
  >;
};

/** A fake WebRtcTransport: counters tests bump between ticks. */
function makeTransport(
  id: string,
  direction: "send" | "recv",
  received: number,
  sent: number,
  room = "aaaabbbbccccdddd",
): FakeTransport {
  const self = {
    id,
    direction,
    received,
    sent,
    room,
    getStats: async () => [
      { bytesReceived: self.received, bytesSent: self.sent },
    ],
  };

  return self;
}

/** A controllable clock: tests step it between ticks. */
let nowMs: number;

beforeEach(() => {
  nowMs = 1_700_000_000_000;
});

function makeRecorder(
  db: Db,
  transports: FakeTransport[],
  occupied: { id: string; peers: number }[],
  extra: { retentionMs?: number } = {},
) {
  const media: Pick<Media, "forEachTransport"> = {
    forEachTransport(visit) {
      for (const transport of transports) {
        visit(transport.room, "p1" as PeerId, {
          transport: transport as unknown as WebRtcTransport,
          direction: transport.direction,
        });
      }
    },
  };

  return createNetHistory({
    db,
    media,
    rooms: {
      listRooms: () =>
        occupied.map((room) => ({
          id: room.id,
          createdAt: nowMs,
          expiresAt: nowMs,
          peerCount: room.peers,
        })),
    },
    retentionMs: extra.retentionMs,
    now: () => nowMs,
  });
}

describe("network history sampler", () => {
  it("diffs cumulative counters and attributes them by direction", async () => {
    const { db, sqlite } = openMetricsDatabase(":memory:");
    const send = makeTransport("send-1", "send", 1_000, 50);
    const recv = makeTransport("recv-1", "recv", 0, 500);
    const recorder = makeRecorder(db, [send, recv], [
      { id: "aaaabbbbccccdddd", peers: 3 },
    ]);

    recorder.roomCreated("aaaabbbbccccdddd");

    // First tick: baselines only — a transport seen for the first
    // time has no delta (its pre-tick bytes are unknowable).
    await recorder.tick();

    const first = recorder.read("1h").rooms[0];

    expect(first?.inBytes).toBe(0);
    expect(first?.outBytes).toBe(0);

    // Second tick: +2000 received on send (IN), +2000 sent on recv
    // (OUT) — the provider-bill directions.
    send.received += 2_000;
    send.sent += 10;
    recv.sent += 2_000;
    nowMs += 10_000;

    await recorder.tick();

    expect(recorder.read("1h").rooms[0]).toMatchObject({
      id: "aaaabbbbccccdddd",
      inBytes: 2_000,
      outBytes: 2_000,
      peakPeers: 3,
      endedAt: null,
    });

    sqlite.close();
  });

  it("records occupied rooms with no transports as zero traffic", async () => {
    const { db, sqlite } = openMetricsDatabase(":memory:");
    const recorder = makeRecorder(db, [], [{ id: "aaaabbbbccccdddd", peers: 2 }]);

    recorder.roomCreated("aaaabbbbccccdddd");
    await recorder.tick();

    // Occupancy is half the forensic answer: a room that lived but
    // moved zero bytes must still show up.
    expect(recorder.read("1h").rooms[0]).toMatchObject({
      id: "aaaabbbbccccdddd",
      inBytes: 0,
      outBytes: 0,
      peakPeers: 2,
    });

    sqlite.close();
  });

  it("ends reaped rooms and orders live sessions first", async () => {
    const { db, sqlite } = openMetricsDatabase(":memory:");
    const recorder = makeRecorder(db, [], []);

    recorder.roomCreated("dead0000dead0000");
    nowMs += 1_000;
    recorder.roomEnded("dead0000dead0000");
    recorder.roomCreated("aaaabbbbccccdddd");

    const rooms = recorder.read("1h").rooms;

    expect(rooms[0]?.id).toBe("aaaabbbbccccdddd"); // live first
    expect(rooms[0]?.endedAt).toBeNull();
    expect(rooms[1]?.id).toBe("dead0000dead0000");
    expect(rooms[1]?.endedAt).toBe(1_700_000_001_000);

    sqlite.close();
  });

  it("recovers orphaned live sessions at restart", async () => {
    const { db, sqlite } = openMetricsDatabase(":memory:");
    const first = makeRecorder(db, [], [{ id: "aaaabbbbccccdddd", peers: 1 }]);

    first.roomCreated("aaaabbbbccccdddd");
    await first.tick();

    // Crash: no roomEnded. A new process on the same database runs
    // recovery in start().
    nowMs += 60_000;
    const second = makeRecorder(db, [], []);

    second.start();

    const room = second.read("1h").rooms[0];

    expect(room?.endedAt).toBe(1_700_000_000_000); // last sample tick
    expect(room?.startedAt).toBe(1_700_000_000_000);

    sqlite.close();
  });

  it("spares restored rooms: a live registry room is no orphan (ROOM1)", async () => {
    const { db, sqlite } = openMetricsDatabase(":memory:");
    const first = makeRecorder(db, [], [{ id: "aaaabbbbccccdddd", peers: 1 }]);

    first.roomCreated("aaaabbbbccccdddd");
    await first.tick();

    // Restart WITH restore: the registry knows the room again (the
    // occupied fake is the restored state), so its session row must
    // survive recovery — same logical room, same session.
    nowMs += 60_000;
    const second = makeRecorder(db, [], [{ id: "aaaabbbbccccdddd", peers: 0 }]);

    second.start();

    const room = second.read("1h").rooms[0];

    expect(room?.endedAt).toBeNull(); // still open
    expect(room?.startedAt).toBe(1_700_000_000_000); // original birth

    // And it still ends honestly when the room actually reaps.
    second.roomEnded("aaaabbbbccccdddd");
    expect(second.read("1h").rooms[0]?.endedAt).toBe(nowMs);

    sqlite.close();
  });

  it("ends live sessions on graceful shutdown", async () => {
    const { db, sqlite } = openMetricsDatabase(":memory:");
    const recorder = makeRecorder(db, [], [{ id: "aaaabbbbccccdddd", peers: 1 }]);

    recorder.roomCreated("aaaabbbbccccdddd");
    recorder.close();

    const room = recorder.read("1h").rooms[0];

    expect(room?.endedAt).toBe(nowMs);

    sqlite.close();
  });

  it("buckets the window with fixed-length points and busiest-tick peers", () => {
    const { db, sqlite } = openMetricsDatabase(":memory:");
    const recorder = makeRecorder(db, [], []);

    // Two rooms sampled at the same ticks — per-tick occupancy sums
    // across rooms; the bucket reports the busiest tick. Rows sit
    // 600 s into the 1 h window: buckets 60/61 of (from, to].
    sqlite.exec(
      `insert into network_sample (t, room_id, in_bytes, out_bytes, peers) values
        (${nowMs - 3_000_000}, 'aaaabbbbccccdddd', 100, 900, 2),
        (${nowMs - 3_000_000}, 'eeeeffffeeeeffff', 0, 700, 3),
        (${nowMs - 2_990_000}, 'aaaabbbbccccdddd', 0, 0, 1)`,
    );

    const history = recorder.read("1h");

    // 1h window: 10 s buckets, no downsampling needed.
    expect(history.bucketMs).toBe(10_000);
    expect(history.points).toHaveLength(360);

    expect(history.points[60]).toMatchObject({
      inBytes: 100,
      outBytes: 1_600,
      peers: 5,
    });
    expect(history.points[61]).toMatchObject({
      inBytes: 0,
      outBytes: 0,
      peers: 1,
    });

    // Idle buckets still exist — zero is data.
    expect(history.points[0]).toMatchObject({
      inBytes: 0,
      outBytes: 0,
      peers: 0,
    });

    // Per-room totals over the window.
    const byId = new Map(history.rooms.map((room) => [room.id, room]));

    expect(byId.get("aaaabbbbccccdddd")).toMatchObject({
      inBytes: 100,
      outBytes: 900,
      peakPeers: 2,
    });
    expect(byId.get("eeeeffffeeeeffff")).toMatchObject({
      inBytes: 0,
      outBytes: 700,
      peakPeers: 3,
    });

    sqlite.close();
  });

  it("reads the all-time window from the earliest stored evidence", () => {
    const { db, sqlite } = openMetricsDatabase(":memory:");
    const recorder = makeRecorder(db, [], []);

    // Oldest evidence: a session 3 days back, a sample 2 days back.
    sqlite.exec(
      `insert into network_sample (t, room_id, in_bytes, out_bytes, peers) values
        (${nowMs - 2 * 24 * 3600 * 1000}, 'aaaabbbbccccdddd', 5, 6, 1)`,
    );
    sqlite.exec(
      `insert into room_session (room_id, started_at, ended_at) values
        ('aaaabbbbccccdddd', ${nowMs - 3 * 24 * 3600 * 1000}, ${nowMs - 2 * 24 * 3600 * 1000})`,
    );

    const history = recorder.read("all");

    expect(history.fromMs).toBe(nowMs - 3 * 24 * 3600 * 1000);
    // 3 days / 480 buckets = 9-minute buckets, above the 10 s floor.
    expect(history.bucketMs).toBe(Math.ceil((3 * 24 * 3600 * 1000) / 480));
    expect(history.points).toHaveLength(480);
    expect(history.rooms[0]).toMatchObject({
      id: "aaaabbbbccccdddd",
      inBytes: 5,
      outBytes: 6,
    });

    // Empty store: a sane 24 h span of zeros instead of a span of 0.
    const { db: emptyDb, sqlite: emptySqlite } = openMetricsDatabase(":memory:");
    const empty = makeRecorder(emptyDb, [], []).read("all");

    expect(empty.fromMs).toBe(nowMs - 24 * 3600 * 1000);

    emptySqlite.close();
    sqlite.close();
  });

  it("downsamples long windows and prunes past retention", () => {
    const { db, sqlite } = openMetricsDatabase(":memory:");
    const recorder = makeRecorder(db, [], [], { retentionMs: 20_000 });

    sqlite.exec(
      `insert into network_sample (t, room_id, in_bytes, out_bytes, peers) values
        (${nowMs - 60_000}, 'old00000old00000', 1, 2, 1),
        (${nowMs - 5_000}, 'new00000new00000', 3, 4, 2)`,
    );
    sqlite.exec(
      `insert into room_session (room_id, started_at, ended_at) values
        ('old00000old00000', ${nowMs - 61_000}, ${nowMs - 60_000}),
        ('new00000new00000', ${nowMs - 6_000}, ${nowMs - 5_000})`,
    );

    // start() runs recovery + retention pruning.
    recorder.start();

    // 7d window: 480 buckets.
    const history = recorder.read("7d");

    expect(history.bucketMs).toBe(Math.ceil((7 * 24 * 3600 * 1000) / 480));
    expect(history.points).toHaveLength(480);

    const ids = new Set(history.rooms.map((room) => room.id));

    expect(ids.has("old00000old00000")).toBe(false); // pruned
    expect(ids.has("new00000new00000")).toBe(true);

    sqlite.close();
  });
});
