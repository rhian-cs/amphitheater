import { describe, expect, it } from "vitest";
import { buildShareStatsView } from "./streamStats";
import type { ShareStatsAccumulator } from "./streamStats";

/** A minimal RTCStatsReport: keyed entries, iterable values. */
function fakeReport(stats: object[]): RTCStatsReport {
  const byId = new Map(
    stats.map((entry) => [(entry as { id: string }).id, entry]),
  );

  return {
    get: (id: string) => byId.get(id),
    values: () => byId.values(),
  } as unknown as RTCStatsReport;
}

function videoReport(overrides: object = {}): RTCStatsReport {
  return fakeReport([
    {
      id: "V",
      type: "inbound-rtp",
      codecId: "CV",
      frameWidth: 1920,
      frameHeight: 1080,
      framesPerSecond: 29.82,
      jitter: 0.0031,
      packetsLost: 12,
      packetsReceived: 9888,
      bytesReceived: 1_000_000,
      timestamp: 5_000,
      ...overrides,
    },
    { id: "CV", type: "codec", mimeType: "video/VP8" },
  ]);
}

function audioReport(overrides: object = {}): RTCStatsReport {
  return fakeReport([
    {
      id: "A",
      type: "inbound-rtp",
      codecId: "CA",
      jitter: 0.0042,
      packetsLost: 0,
      packetsReceived: 500,
      bytesReceived: 50_000,
      timestamp: 5_000,
      ...overrides,
    },
    { id: "CA", type: "codec", mimeType: "audio/opus" },
  ]);
}

describe("buildShareStatsView", () => {
  it("parses both kinds: codec, geometry, fps, jitter, loss", () => {
    const { view, next } = buildShareStatsView(null, {
      video: videoReport(),
      audio: audioReport(),
    });

    expect(view.video).toEqual({
      codec: "VP8",
      width: 1920,
      height: 1080,
      fps: 29.82,
      jitterMs: 3.1,
      lossPct: 0.1, // 12 lost of 9900 expected
      bitrateKbps: null, // first poll has no previous to diff
    });
    expect(view.audio).toEqual({
      codec: "opus",
      width: null,
      height: null,
      fps: null,
      jitterMs: 4.2,
      lossPct: 0,
      bitrateKbps: null,
    });

    // The accumulator carries exactly what the next diff needs.
    expect(next.video).toEqual({ bytesReceived: 1_000_000, timestamp: 5_000 });
    expect(next.audio).toEqual({ bytesReceived: 50_000, timestamp: 5_000 });
  });

  it("diffs bitrate from the previous poll's byte counters", () => {
    const previous: ShareStatsAccumulator = {
      video: { bytesReceived: 1_000_000, timestamp: 5_000 },
    };

    // +750 000 bytes over one second = 6 000 000 bits/s = 6000 kbps.
    const { view } = buildShareStatsView(previous, {
      video: videoReport({ bytesReceived: 1_750_000, timestamp: 6_000 }),
    });

    expect(view.video?.bitrateKbps).toBe(6000);
  });

  it("reads unknown bitrate when counters reset or the clock stalls", () => {
    const previous: ShareStatsAccumulator = {
      video: { bytesReceived: 2_000_000, timestamp: 5_000 },
    };

    const reset = buildShareStatsView(previous, {
      video: videoReport({ bytesReceived: 1_000_000, timestamp: 6_000 }),
    });
    const stalled = buildShareStatsView(previous, {
      video: videoReport({ bytesReceived: 2_000_000, timestamp: 5_000 }),
    });

    expect(reset.view.video?.bitrateKbps).toBeNull();
    expect(stalled.view.video?.bitrateKbps).toBeNull();
  });

  it("skips kinds whose report has no inbound-rtp entry", () => {
    const empty = fakeReport([
      { id: "CV", type: "codec", mimeType: "video/VP8" },
    ]);

    const { view, next } = buildShareStatsView(null, {
      video: empty,
      audio: undefined,
    });

    expect(view.video).toBeUndefined();
    expect(next.video).toBeUndefined();
  });

  it("degrades missing or malformed fields to nulls, never garbage", () => {
    const sparse = fakeReport([
      {
        id: "V",
        type: "inbound-rtp",
        // no codecId, no geometry, jitter is a string, counters absent
        jitter: "lots",
        timestamp: Number.NaN,
      },
    ]);

    const { view } = buildShareStatsView(null, { video: sparse });

    expect(view.video).toEqual({
      codec: null,
      width: null,
      height: null,
      fps: null,
      jitterMs: null,
      lossPct: null,
      bitrateKbps: null,
    });
  });

  it("rounds sub-millisecond jitter and sub-percent loss honestly", () => {
    const { view } = buildShareStatsView(null, {
      video: videoReport({
        jitter: 0.00004,
        packetsLost: 1,
        packetsReceived: 99_999,
      }),
    });

    expect(view.video?.jitterMs).toBe(0);
    // 1 lost of 100 000 = 0.001 % — below one decimal, but not unknown.
    expect(view.video?.lossPct).toBe(0);
  });
});
