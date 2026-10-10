import { useTranslation } from "react-i18next";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  AdminNetworkHistory,
  AdminNetworkRoomSession,
} from "@amphi/shared/admin";
import type { AdminNetworkWindow } from "../../api";
import {
  formatBitrate,
  formatBytes,
  formatDuration,
  formatTimestamp,
} from "./format";

/**
 * The pane's phase-2 network card: room-attributed traffic history.
 * The use case is forensic — "my provider says too much traffic;
 * was it the app, and which rooms?" — so the numbers carry the truth
 * (a readout line always shows a concrete point, hovered or latest)
 * and the chart carries the shape. Out is amber because out is the
 * side provider alerts are about; in is neutral.
 */

const WINDOWS: AdminNetworkWindow[] = ["1h", "24h", "7d", "all"];

export function NetworkCard({
  history,
  window,
  onWindowChange,
  loadFailed,
  className = "",
}: {
  history: AdminNetworkHistory | null;
  window: AdminNetworkWindow;
  onWindowChange: (next: AdminNetworkWindow) => void;
  loadFailed: boolean;
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <section
      aria-label={t("admin.network.title")}
      className={`rounded-lg border border-neutral-800 bg-neutral-900/60 p-4 ${className}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("admin.network.title")}
        </h2>

        <div role="group" aria-label={t("admin.network.windowLabel")}>
          {WINDOWS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === window}
              aria-label={t(`admin.network.window.${option}`)}
              onClick={() => onWindowChange(option)}
              className={`rounded px-2 py-0.5 text-xs font-medium ${
                option === window
                  ? "bg-neutral-700 text-neutral-100"
                  : "text-neutral-400 hover:text-neutral-200"
              }`}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      {loadFailed && (
        <p role="alert" className="mt-2 text-xs text-red-400">
          {t("admin.network.stale")}
        </p>
      )}

      {history ? <HistoryBody history={history} /> : null}
    </section>
  );
}

function HistoryBody({ history }: { history: AdminNetworkHistory }) {
  const { t } = useTranslation();

  const bucketSeconds = history.bucketMs / 1000;
  const lastPoint = history.points[history.points.length - 1];
  const totalIn = history.points.reduce((sum, point) => sum + point.inBytes, 0);
  const totalOut = history.points.reduce((sum, point) => sum + point.outBytes, 0);
  const peakOut = Math.max(
    ...history.points.map((point) => point.outBytes / bucketSeconds),
    0,
  );
  const hasTraffic = totalIn > 0 || totalOut > 0;

  return (
    <>
      <p className="mt-2 text-sm text-neutral-300">
        {t("admin.network.totals", {
          in: formatBytes(totalIn),
          out: formatBytes(totalOut),
        })}
        {hasTraffic && (
          <>
            {" · "}
            {t("admin.network.peakOut", { rate: formatBitrate(peakOut) })}
          </>
        )}
      </p>

      {hasTraffic ? (
        <div className="mt-3">
          <RateChart history={history} bucketSeconds={bucketSeconds} />

          {/* The always-on readout: the latest point, no hover needed
           *  — the graph carries the shape, the numbers carry the truth. */}
          <p className="mt-1 font-mono text-xs text-neutral-300">
            {t("admin.network.readout", {
              time: new Date(lastPoint?.t ?? history.toMs).toLocaleTimeString(
                undefined,
                { hour: "2-digit", minute: "2-digit" },
              ),
              in: formatBitrate(
                lastPoint ? lastPoint.inBytes / bucketSeconds : null,
              ),
              out: formatBitrate(
                lastPoint ? lastPoint.outBytes / bucketSeconds : null,
              ),
              peers: lastPoint?.peers ?? 0,
            })}
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-neutral-400">
          {t("admin.network.empty")}
        </p>
      )}

      <RoomSessionsTable
        rooms={history.rooms}
        nowMs={history.toMs}
        className="mt-4"
      />
    </>
  );
}

/** The traffic chart (recharts): out is amber and filled because out
 *  is the side provider alerts are about; in rides on top, neutral.
 *  Hover shows the same readout as the always-on line below, with the
 *  hovered point's exact numbers. */
function RateChart({
  history,
  bucketSeconds,
}: {
  history: AdminNetworkHistory;
  bucketSeconds: number;
}) {
  const { t } = useTranslation();

  const data = history.points.map((point) => ({
    t: point.t,
    peers: point.peers,
    inRate: point.inBytes / bucketSeconds,
    outRate: point.outBytes / bucketSeconds,
  }));

  return (
    <div className="h-36 w-full" role="img" aria-label={t("admin.network.chartLabel")}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid horizontal vertical={false} stroke="var(--color-neutral-800)" />

          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={[history.fromMs, history.toMs]}
            tickFormatter={formatTickTime}
            stroke="var(--color-neutral-800)"
            tick={{ fill: "var(--color-neutral-500)", fontSize: 10 }}
            tickLine={false}
            minTickGap={48}
          />

          <YAxis
            width={44}
            tickFormatter={(rate: number) => formatBitrate(rate)}
            stroke="var(--color-neutral-800)"
            tick={{ fill: "var(--color-neutral-500)", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            tickCount={3}
          />

          <Tooltip content={<TrafficTooltip bucketSeconds={bucketSeconds} />} />

          {/* The 5 s poll re-renders constantly — animation would flicker. */}
          <Area
            dataKey="outRate"
            name={t("admin.network.outSeries")}
            stroke="var(--color-primary)"
            strokeWidth={1.5}
            fill="var(--color-primary)"
            fillOpacity={0.15}
            isAnimationActive={false}
          />
          <Area
            dataKey="inRate"
            name={t("admin.network.inSeries")}
            stroke="var(--color-neutral-400)"
            strokeWidth={1.5}
            fill="transparent"
            fillOpacity={0}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Recharts hands us the hovered row; we render it as the readout. */
function TrafficTooltip({
  active,
  payload,
  bucketSeconds,
}: {
  active?: boolean;
  payload?: { payload: { t: number; peers: number; inRate: number; outRate: number } }[];
  bucketSeconds: number;
}) {
  const { t } = useTranslation();
  const point = active ? payload?.[0]?.payload : undefined;

  if (!point) return null;

  return (
    <p className="rounded border border-neutral-800 bg-neutral-900 px-2 py-1 font-mono text-xs text-neutral-200 shadow-lg">
      {t("admin.network.readout", {
        time: new Date(point.t).toLocaleTimeString(undefined, {
          hour: "2-digit",
          minute: "2-digit",
        }),
        in: formatBitrate(point.inRate),
        out: formatBitrate(point.outRate),
        peers: point.peers,
      })}
      <span className="text-neutral-500">
        {" · "}
        {t("admin.network.perBucket", { seconds: Math.round(bucketSeconds) })}
      </span>
    </p>
  );
}

function formatTickTime(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function RoomSessionsTable({
  rooms,
  nowMs,
  className = "",
}: {
  rooms: AdminNetworkRoomSession[];
  /** The history's server-side "now" — live durations derive from it
   *  instead of Date.now(), keeping render pure. */
  nowMs: number;
  className?: string;
}) {
  const { t } = useTranslation();

  if (rooms.length === 0) {
    return (
      <p className={`text-sm text-neutral-400 ${className}`}>
        {t("admin.network.noRooms")}
      </p>
    );
  }

  return (
    <div className={className}>
      <h3 className="text-xs font-semibold tracking-wider text-neutral-400 uppercase">
        {t("admin.network.roomsTitle")}
      </h3>

      <table className="mt-2 w-full text-left text-sm">
        <thead>
          <tr className="text-xs tracking-wider text-neutral-500 uppercase">
            <th scope="col" className="py-1 pr-3 font-medium">
              {t("admin.network.colRoom")}
            </th>
            <th scope="col" className="py-1 pr-3 font-medium">
              {t("admin.network.colWhen")}
            </th>
            <th scope="col" className="py-1 pr-3 font-medium">
              {t("admin.network.colDuration")}
            </th>
            <th scope="col" className="py-1 pr-3 text-right font-medium">
              {t("admin.network.colIn")}
            </th>
            <th scope="col" className="py-1 pr-3 text-right font-medium">
              {t("admin.network.colOut")}
            </th>
            <th scope="col" className="py-1 text-right font-medium">
              {t("admin.network.colPeaks")}
            </th>
          </tr>
        </thead>

        <tbody>
          {rooms.map((room) => {
            const endedAt = room.endedAt;

            return (
              <tr key={room.id} className="border-t border-neutral-800/60">
                <td className="py-1.5 pr-3 font-mono text-neutral-200">
                  {room.id}
                </td>

                <td className="py-1.5 pr-3 text-neutral-300">
                  {formatTimestamp(room.startedAt)}
                  {endedAt == null ? (
                    <span className="ml-2 text-primary-strong">
                      {t("admin.network.live")}
                    </span>
                  ) : (
                    ` → ${formatTimestamp(endedAt)}`
                  )}
                </td>

                <td className="py-1.5 pr-3 text-neutral-300">
                  {formatDuration((endedAt ?? nowMs) - room.startedAt)}
                </td>

                <td className="py-1.5 pr-3 text-right font-mono text-neutral-200">
                  {formatBytes(room.inBytes)}
                </td>

                <td className="py-1.5 pr-3 text-right font-mono text-neutral-200">
                  {formatBytes(room.outBytes)}
                </td>

                <td className="py-1.5 text-right font-mono text-neutral-200">
                  {room.peakPeers}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
