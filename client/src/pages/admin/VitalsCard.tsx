import { useTranslation } from "react-i18next";
import type { AdminVitals } from "@amphi/shared/admin";
import { formatBytes, formatPercent, formatUptime } from "./format";

/**
 * The pane's phase-1 vitals card (9b): CPU, memory, uptime. A regular
 * pane — dark, one step brighter than the page, no accent wash (amber
 * is reserved for the meter fills and real highlights like the OTP
 * card). Memory meters for the node and worker self-scale to their own
 * high-water peak (×1.25 headroom, tick at the peak) — against a host
 * budget they'd be invisible slivers, and RSS typically rides its peak
 * anyway; the interesting signal is drift toward the tick. Only the
 * container row scales against a real budget (its cgroup limit).
 */

/** Worker + node rows share this: bar scale from peak, ×1.25 headroom. */
function selfScalePeak(current: number | null, peak: number): number {
  return ((peak > 0 ? peak : current) || 1) * 1.25;
}

/** One meter row: label · track · value stack. The bar carries the
 *  shape; the numbers carry the truth — valueText is the headline,
 *  subText the context it's measured against (peak, budget, core). */
function MeterRow({
  label,
  ratio,
  valueText,
  subText,
  labelTitle,
}: {
  label: string;
  ratio: number;
  valueText: string;
  subText?: string;
  labelTitle?: string;
}) {
  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;

  return (
    <div className="flex items-center gap-3 text-sm">
      <span
        className="w-24 shrink-0 truncate text-neutral-400"
        title={labelTitle}
      >
        {label}
      </span>

      <div className="relative h-1.5 flex-1 rounded bg-neutral-800">
        <div
          className="absolute inset-y-0 left-0 rounded bg-primary"
          style={{ width: `${(clamped * 100).toFixed(1)}%` }}
        />
      </div>

      <span className="flex w-24 shrink-0 flex-col items-end">
        <span className="font-mono text-neutral-100">{valueText}</span>
        {subText && (
          <span className="text-[11px] leading-tight text-neutral-500">
            {subText}
          </span>
        )}
      </span>
    </div>
  );
}

function SectionLabel({ text }: { text: string }) {
  return (
    <h3 className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
      {text}
    </h3>
  );
}

export function VitalsCard({
  vitals,
  className = "",
}: {
  vitals: AdminVitals;
  className?: string;
}) {
  const { t } = useTranslation();
  const { memory, process, worker } = vitals;

  const hasContainer = memory.containerCurrentBytes != null;
  const containerBudget = memory.containerMaxBytes ?? memory.totalBytes;
  const containerRatio =
    hasContainer && containerBudget > 0
      ? memory.containerCurrentBytes! / containerBudget
      : 0;

  const workerScale = selfScalePeak(
    worker?.rssBytes ?? null,
    worker?.maxRssBytes ?? 0,
  );
  const nodeScale = selfScalePeak(process.rssBytes, process.maxRssBytes);

  return (
    <section
      aria-label={t("admin.vitals.title")}
      className={`rounded-lg border border-neutral-800 bg-neutral-900/60 p-4 ${className}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("admin.vitals.title")}
        </h2>

        <p className="font-mono text-sm text-neutral-100">
          {t("admin.vitals.uptime", { uptime: formatUptime(vitals.uptimeMs) })}
        </p>
      </div>

      <div className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <section aria-label={t("admin.vitals.cpu")}>
          <SectionLabel text={t("admin.vitals.cpu")} />

          <div className="mt-2 space-y-2">
            <MeterRow
              label={t("admin.vitals.node")}
              ratio={(process.cpuPercent ?? 0) / 100}
              valueText={formatPercent(process.cpuPercent)}
              subText={t("admin.vitals.oneCore")}
            />

            <MeterRow
              label={t("admin.vitals.worker")}
              ratio={(worker?.cpuPercent ?? 0) / 100}
              valueText={formatPercent(worker?.cpuPercent ?? null)}
              subText={t("admin.vitals.oneCore")}
            />
          </div>
        </section>

        <section aria-label={t("admin.vitals.memory")}>
          <SectionLabel text={t("admin.vitals.memory")} />

          <div className="mt-2 space-y-2">
            {hasContainer && (
              <MeterRow
                label={t(
                  memory.containerMaxBytes == null
                    ? "admin.vitals.containerNoLimit"
                    : "admin.vitals.container",
                )}
                ratio={containerRatio}
                valueText={formatBytes(memory.containerCurrentBytes)}
                subText={
                  memory.containerMaxBytes != null
                    ? t("admin.vitals.ofBudget", {
                        budget: formatBytes(memory.containerMaxBytes),
                      })
                    : undefined
                }
                labelTitle={t("admin.vitals.containerTitle")}
              />
            )}

            <MeterRow
              label={t("admin.vitals.worker")}
              ratio={worker?.rssBytes != null ? worker.rssBytes / workerScale : 0}
              valueText={formatBytes(worker?.rssBytes ?? null)}
              subText={
                worker
                  ? t("admin.vitals.peak", {
                      value: formatBytes(worker.maxRssBytes),
                    })
                  : undefined
              }
              labelTitle={t("admin.vitals.selfScaledTitle")}
            />

            <MeterRow
              label={t("admin.vitals.node")}
              ratio={process.rssBytes / nodeScale}
              valueText={formatBytes(process.rssBytes)}
              subText={t("admin.vitals.peak", {
                value: formatBytes(process.maxRssBytes),
              })}
              labelTitle={t("admin.vitals.selfScaledTitle")}
            />
          </div>

          <p className="mt-2 text-xs text-neutral-400">
            {t("admin.vitals.host", {
              used: formatBytes(memory.totalBytes - memory.freeBytes),
              free: formatBytes(memory.freeBytes),
              total: formatBytes(memory.totalBytes),
            })}
          </p>
        </section>
      </div>

      {worker == null && (
        <p className="mt-4 text-xs text-neutral-400">
          {t("admin.vitals.mediaIdle")}
        </p>
      )}
    </section>
  );
}
