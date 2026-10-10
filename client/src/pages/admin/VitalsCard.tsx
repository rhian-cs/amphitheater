import { useTranslation } from "react-i18next";
import type { AdminVitals } from "@amphi/shared/admin";
import { formatBytes, formatPercent, formatUptime } from "./format";

/**
 * The pane's phase-1 vitals card (9b): CPU, memory, uptime. A regular
 * pane — dark, one step brighter than the page, no accent wash (amber
 * is reserved for data fills and real highlights like the OTP card).
 *
 * Memory is ONE stacked bar against the system total: the app's two
 * processes (node amber, mediasoup deep-amber — same warm family,
 * both "us") inside the rest of the system's usage (neutral); empty
 * track is free memory. The answer it exists to give at a glance:
 * how much of the host is this app. Numbers live in the legend and
 * the host line — the bar carries proportions, not values.
 */

/** One meter row: label · track · value stack. The bar carries the
 *  shape; the numbers carry the truth — valueText is the headline,
 *  subText the context it's measured against (core). */
function MeterRow({
  label,
  ratio,
  valueText,
  subText,
}: {
  label: string;
  ratio: number;
  valueText: string;
  subText?: string;
}) {
  const clamped = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-24 shrink-0 truncate text-neutral-400">{label}</span>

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

/** One legend row under the memory bar: color dot · label · value
 *  (+ optional sub-line, e.g. the RSS peak). */
function LegendRow({
  swatchClass,
  label,
  labelTitle,
  valueText,
  subText,
}: {
  swatchClass: string;
  label: string;
  labelTitle?: string;
  valueText: string;
  subText?: string;
}) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className={`h-2 w-2 shrink-0 rounded-sm ${swatchClass}`} />

      <span
        className="flex-1 truncate text-neutral-400"
        title={labelTitle}
      >
        {label}
      </span>

      <span className="flex flex-col items-end">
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

  const nodeBytes = process.rssBytes;
  const workerBytes = worker?.rssBytes ?? 0;
  const usedBytes = memory.totalBytes - memory.freeBytes;

  // Everything the host uses that isn't us. Unknown worker RSS (no
  // /proc) stays 0 here — the rest of the system absorbs it, which
  // is honest: total-minus-free is measured, our parts are not.
  const otherBytes = Math.max(0, usedBytes - nodeBytes - workerBytes);

  const pct = (bytes: number) =>
    memory.totalBytes > 0
      ? `${((bytes / memory.totalBytes) * 100).toFixed(2)}%`
      : "0%";

  const workerValueText = formatBytes(worker?.rssBytes ?? null);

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

          <div
            role="img"
            aria-label={t("admin.vitals.composition", {
              node: formatBytes(nodeBytes),
              worker: workerValueText,
              other: formatBytes(otherBytes),
              total: formatBytes(memory.totalBytes),
            })}
            className="mt-2 flex h-2 w-full overflow-hidden rounded bg-neutral-800"
          >
            <div
              className="bg-primary"
              style={{ width: pct(nodeBytes) }}
              title={t("admin.vitals.node")}
            />

            <div
              className="bg-primary-soft"
              style={{ width: pct(workerBytes) }}
              title={t("admin.vitals.worker")}
            />

            <div
              className="bg-neutral-600"
              style={{ width: pct(otherBytes) }}
              title={t("admin.vitals.other")}
            />
          </div>

          <div className="mt-2 space-y-2">
            <LegendRow
              swatchClass="bg-primary"
              label={t("admin.vitals.node")}
              valueText={formatBytes(nodeBytes)}
              subText={t("admin.vitals.peak", {
                value: formatBytes(process.maxRssBytes),
              })}
            />

            <LegendRow
              swatchClass="bg-primary-soft"
              label={t("admin.vitals.worker")}
              valueText={workerValueText}
              subText={
                worker
                  ? t("admin.vitals.peak", {
                      value: formatBytes(worker.maxRssBytes),
                    })
                  : undefined
              }
            />

            <LegendRow
              swatchClass="bg-neutral-600"
              label={t("admin.vitals.other")}
              labelTitle={t("admin.vitals.otherTitle")}
              valueText={formatBytes(otherBytes)}
            />
          </div>

          <p className="mt-2 text-xs text-neutral-400">
            {t("admin.vitals.host", {
              used: formatBytes(usedBytes),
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
