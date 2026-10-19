import { useTranslation } from "react-i18next";
import type { ReactNode } from "react";
import type { KindStatsView, ShareStatsView } from "../../media/streamStats";

/** Where a report was silent — the panel never shows blanks or garbage. */
const MISSING_VALUE = "—";

/**
 * The tile's stats readout: one section per kind the sharer sends,
 * label/value rows of everything the browser's inbound report offers
 * for free. Pure rendering — polling and diffing live in useTileStats;
 * this file only turns a ShareStatsView into rows.
 */

/* ---- value formatters (module-private, null → "—") ------------------ */

function formatResolution({ width, height }: KindStatsView): string {
  return width !== null && height !== null
    ? `${width} × ${height}`
    : MISSING_VALUE;
}

function formatFps(fps: number | null): string {
  return fps !== null ? fps.toFixed(1) : MISSING_VALUE;
}

function formatBitrate(kbps: number | null): string {
  if (kbps === null) return MISSING_VALUE;

  return kbps >= 1_000
    ? `${(kbps / 1_000).toFixed(1)} Mb/s`
    : `${Math.round(kbps)} kb/s`;
}

function formatMs(ms: number | null): string {
  return ms !== null ? `${ms.toFixed(1)} ms` : MISSING_VALUE;
}

function formatPct(pct: number | null): string {
  return pct !== null ? `${pct.toFixed(1)} %` : MISSING_VALUE;
}

/* ---- row models: one builder per kind, the renderer stays dumb ------ */

type StatsRowModel = { label: string; value: ReactNode };

type Translate = ReturnType<typeof useTranslation>["t"];

/** Current fps, with the sharer's declared target dimmed beside it. */
function fpsValue(fps: number | null, targetFps: number | undefined) {
  if (targetFps === undefined) return formatFps(fps);

  return (
    <>
      {formatFps(fps)} <span className="text-neutral-400">/ {targetFps}</span>
    </>
  );
}

/** Rows every kind gets, whatever the codec family. */
function commonRows(stats: KindStatsView, t: Translate): StatsRowModel[] {
  return [
    {
      label: t("room.live.watch.stats.bitrate"),
      value: formatBitrate(stats.bitrateKbps),
    },
    {
      label: t("room.live.watch.stats.jitter"),
      value: formatMs(stats.jitterMs),
    },
    { label: t("room.live.watch.stats.loss"), value: formatPct(stats.lossPct) },
    {
      label: t("room.live.watch.stats.codec"),
      value: stats.codec ?? MISSING_VALUE,
    },
  ];
}

function videoRows(
  stats: KindStatsView,
  targetFps: number | undefined,
  t: Translate,
): StatsRowModel[] {
  return [
    {
      label: t("room.live.watch.stats.resolution"),
      value: formatResolution(stats),
    },
    {
      label: t("room.live.watch.stats.fps"),
      value: fpsValue(stats.fps, targetFps),
    },
    ...commonRows(stats, t),
  ];
}

function audioRows(stats: KindStatsView, t: Translate): StatsRowModel[] {
  return commonRows(stats, t);
}

function StatsSection({
  heading,
  rows,
}: {
  heading: string;
  rows: StatsRowModel[];
}) {
  return (
    <section>
      <h3 className="mb-1 text-[11px] font-semibold tracking-wide text-neutral-400 uppercase">
        {heading}
      </h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
        {rows.map((row) => (
          <StatsRow key={row.label} label={row.label} value={row.value} />
        ))}
      </dl>
    </section>
  );
}

/** One label/value row of the panel (dt/dd split for the grid). */
function StatsRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <>
      <dt className="text-neutral-400">{label}</dt>
      <dd className="text-right tabular-nums">{value}</dd>
    </>
  );
}

export function TileStatsPanel({
  view,
  targetFps,
}: {
  view: ShareStatsView;
  /** The sharer's declared fps target, when the share sent one. */
  targetFps?: number;
}) {
  const { t } = useTranslation();

  return (
    <div className="absolute top-2 right-2 rounded-lg border border-neutral-700 bg-black/75 p-3 text-xs leading-relaxed font-mono text-neutral-200 backdrop-blur-sm">
      <div className="flex flex-col gap-2">
        {view.video && (
          <StatsSection
            heading={t("room.live.watch.stats.video")}
            rows={videoRows(view.video, targetFps, t)}
          />
        )}
        {view.audio && (
          <StatsSection
            heading={t("room.live.watch.stats.audio")}
            rows={audioRows(view.audio, t)}
          />
        )}
      </div>
    </div>
  );
}
