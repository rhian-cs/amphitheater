/** Shared admin-pane value formatting. */

export function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

/** Bytes → "412 MiB"-style text; absent values render as a dash. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes)) return "—";

  if (bytes < 1024) return `${Math.round(bytes)} B`;

  const UNITS = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024;
  let unit = 0;

  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }

  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${UNITS[unit]}`;
}

/** Uptime → "3h 12m" / "4m 05s". */
export function formatUptime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (hours > 0) return `${hours}h ${minutes}m`;

  return `${minutes}m ${String(totalSeconds % 60).padStart(2, "0")}s`;
}

/** CPU % over the last window; null (first window) renders as a dash. */
export function formatPercent(percent: number | null): string {
  return percent == null ? "—" : `${percent.toFixed(1)} %`;
}

/** Bytes-per-second → "4.1 Mb/s" (provider units, decimal). */
export function formatBitrate(bytesPerSecond: number | null | undefined): string {
  if (bytesPerSecond == null || !Number.isFinite(bytesPerSecond)) return "—";

  const megabits = (bytesPerSecond * 8) / 1_000_000;

  if (megabits < 0.1) return "< 0.1 Mb/s";

  return `${megabits >= 100 ? Math.round(megabits) : megabits.toFixed(1)} Mb/s`;
}

/** Span → "1h 23m" / "45m" (room session length). */
export function formatDuration(ms: number): string {
  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);

  if (hours > 0) return `${hours}h ${totalMinutes % 60}m`;

  return `${totalMinutes}m`;
}
