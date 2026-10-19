/** Raw per-kind WebRTC reports one watched share can produce. */
export type ShareStatsReport = {
  video?: RTCStatsReport;
  audio?: RTCStatsReport;
};

/** One kind's numbers, parsed and diffed — ready for display. */
export type KindStatsView = {
  codec: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  bitrateKbps: number | null;
  jitterMs: number | null;
  lossPct: number | null;
};

export type ShareStatsView = {
  video?: KindStatsView;
  audio?: KindStatsView;
};

/** Byte counters between polls — the only stateful input bitrate has. */
export type ShareStatsAccumulator = {
  video?: { bytesReceived: number; timestamp: number };
  audio?: { bytesReceived: number; timestamp: number };
};

type ParsedConsumerStats = {
  codec: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  jitterMs: number | null;
  lossPct: number | null;
  bytesReceived: number;
  timestamp: number;
};

/**
 * Turns two raw reports into a display view plus the accumulator the
 * next diff needs — pure on both counts, so tests feed plain objects.
 * Bitrate is bytes-diffed against the previous poll: one report alone
 * can't know a rate, so the first poll shows none.
 */
export function buildShareStatsView(
  previous: ShareStatsAccumulator | null,
  reports: ShareStatsReport,
): { view: ShareStatsView; next: ShareStatsAccumulator } {
  const view: ShareStatsView = {};
  const next: ShareStatsAccumulator = {};

  for (const kind of ["video", "audio"] as const) {
    const parsed = reports[kind] ? parseConsumerStats(reports[kind]) : null;

    if (!parsed) continue;

    view[kind] = {
      codec: parsed.codec,
      width: parsed.width,
      height: parsed.height,
      fps: parsed.fps,
      jitterMs: parsed.jitterMs,
      lossPct: parsed.lossPct,
      bitrateKbps: bitrateKbpsOf(previous?.[kind], parsed),
    };
    next[kind] = {
      bytesReceived: parsed.bytesReceived,
      timestamp: parsed.timestamp,
    };
  }

  return { view, next };
}

/** Pulls the inbound-rtp entry (and its codec) out of a receiver report. */
function parseConsumerStats(
  report: RTCStatsReport,
): ParsedConsumerStats | null {
  let inbound: any = null;

  for (const stats of report.values()) {
    if (stats?.type === "inbound-rtp") {
      inbound = stats;

      break;
    }
  }

  if (!inbound) return null;

  const codecStats = inbound.codecId ? report.get(inbound.codecId) : undefined;

  return {
    codec: codecShortName(codecStats?.mimeType),
    width: toNumberOrNull(inbound.frameWidth),
    height: toNumberOrNull(inbound.frameHeight),
    fps: toNumberOrNull(inbound.framesPerSecond),
    jitterMs: secondsToMsOrNull(inbound.jitter),
    lossPct: lossPctOf(inbound.packetsLost, inbound.packetsReceived),
    bytesReceived: toNumberOrNull(inbound.bytesReceived) ?? 0,
    timestamp: toNumberOrNull(inbound.timestamp) ?? 0,
  };
}

/** "video/VP8" → "VP8"; anything malformed stays null, not garbage. */
function codecShortName(mimeType: unknown): string | null {
  return typeof mimeType === "string"
    ? (mimeType.split("/").at(-1) ?? null)
    : null;
}

function toNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** WebRTC jitter is seconds; humans read milliseconds. */
function secondsToMsOrNull(value: unknown): number | null {
  const seconds = toNumberOrNull(value);

  return seconds === null ? null : Math.round(seconds * 10_000) / 10;
}

/** Lost ÷ expected (received + lost), one decimal. */
function lossPctOf(lost: unknown, received: unknown): number | null {
  const lostCount = toNumberOrNull(lost);
  const receivedCount = toNumberOrNull(received);

  if (lostCount === null || receivedCount === null) return null;

  const expected = lostCount + receivedCount;

  if (expected <= 0) return null;

  return Math.round((lostCount / expected) * 1_000) / 10;
}

/** kbps from one poll to the next; resets and non-monotonic clocks read as unknown. */
function bitrateKbpsOf(
  previous: { bytesReceived: number; timestamp: number } | undefined,
  current: { bytesReceived: number; timestamp: number },
): number | null {
  if (!previous) return null;

  const dBytes = current.bytesReceived - previous.bytesReceived;
  const dSeconds = (current.timestamp - previous.timestamp) / 1_000;

  if (dBytes < 0 || dSeconds <= 0) return null;

  return Math.round(((dBytes * 8) / dSeconds / 1_000) * 10) / 10;
}
