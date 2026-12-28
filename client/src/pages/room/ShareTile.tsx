import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Activity,
  Maximize,
  Minimize,
  PictureInPicture,
  PictureInPicture2,
  Pin,
  PinOff,
  Volume2,
  VolumeX,
  WifiOff,
} from "lucide-react";
import type { WatchedShare } from "../../media/watchClient";
import type { TilePrefs } from "./tilePrefs";
import { useShareVideo } from "./useShareVideo";
import { useTileAudio } from "./useTileAudio";
import { useTileFullscreen } from "./useTileFullscreen";
import { useTilePip } from "./useTilePip";
import { useTileStats } from "./useTileStats";
import { TileStatsPanel } from "./TileStatsPanel";
import { VisitorTag } from "./VisitorTag";

/** Icon-only control riding the video scrim: quiet until hovered. */
function tileButtonClassName(): string {
  return "rounded p-1.5 text-neutral-200 transition hover:bg-white/20 hover:text-white";
}

/**
 * One sharer's tile: their screen video (with any screen audio riding
 * the same element) filling its slot, with name and controls as
 * on-video overlays (D5) — the caption bar under the video is gone.
 * Sizing belongs to the parent (stage grid or spotlight strip); the
 * tile just fills it (`h-full`), letterboxing via object-contain.
 * Element behaviors live in the useTile* hooks next door.
 *
 * `variant` picks the control set: the stage/grid tiles carry the
 * full row (volume slider, fullscreen, stats); a minimized strip
 * tile is ~220px wide, so it keeps the essentials only — mute, pin,
 * PiP. The dropped affordances stay reachable: double-click still
 * fullscreens, and pinning restores the full row.
 *
 * The audio pair (mute, and the slider on the stage) rides only a
 * stream that carries sound — see `hasAudio` below.
 */
export function ShareTile({
  share,
  name,
  isVisitor,
  connected = true,
  variant = "stage",
  pinned = false,
  onTogglePin,
  prefs,
  onToggleMuted,
  onVolumeChange,
  onAutoplayBlocked,
  onToggleStats,
}: {
  share: WatchedShare;
  name: string;
  /** The sharer's standing (audit L3): tagged when anonymous — a
   * badge-less chip is a server-guaranteed account name. */
  isVisitor: boolean;
  /** False while the sharer rides out the grace window (ROOM3): the
   * stream keeps flowing server-side; the chip says the link wobbled. */
  connected?: boolean;
  /** Which slot the tile fills — stage/grid or the minimized strip. */
  variant?: "stage" | "strip";
  /** True while this tile holds the stage (pinned/spotlight). */
  pinned?: boolean;
  /** Provide to show the pin control; the parent owns pin state. */
  onTogglePin?: () => void;
  /** Remembered per-stream viewer preferences (mute, volume, stats). */
  prefs: TilePrefs;
  onToggleMuted: () => void;
  onVolumeChange: (volume: number) => void;
  onAutoplayBlocked: () => void;
  onToggleStats: () => void;
}) {
  const { t } = useTranslation();
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const isStrip = variant === "strip";
  // The audio pair — mute, and the slider on the stage — exists only
  // where there is sound to control: an audio track on the share, or
  // one announced and still landing (TA2), so the pair shows with the
  // tile instead of popping in after it. Keyed on the audio, never on
  // the share's kind: nothing on the wire says "camera" (D7; WC5
  // declined), a webcam never carries any (rule 9), and neither does
  // a screen picked without sound. Pin, fullscreen, PiP and stats
  // stay — they are about the picture.
  const hasAudio = share.audio !== undefined || share.isAudioPending === true;
  // Strip tiles hide the stats button, so suppress polling and panel
  // while minimized — `prefs.isStatsOpen` stays remembered for when
  // the tile returns to the stage/grid.
  const isShowingStats = !isStrip && prefs.isStatsOpen;

  useShareVideo(videoRef, share);
  const { isMuted, volume } = useTileAudio(videoRef, prefs, onAutoplayBlocked);
  const { isFullscreen, toggle: toggleFullscreen } = useTileFullscreen(boxRef);
  const { canPip, isPip, toggle: togglePip } = useTilePip(videoRef);
  const statsView = useTileStats(share.readStats, isShowingStats);

  return (
    <div
      ref={boxRef}
      className="group relative h-full w-full overflow-hidden rounded-lg border border-neutral-700 bg-black"
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        aria-label={t("room.live.watch.tileLabel", { name })}
        // Double-click to fullscreen is the every-video-player
        // convention. Scoped to the video surface so overlay clicks
        // stay single-purpose; the buttons stay the keyboard path
        // (double-click is pointer-only).
        onDoubleClick={() => void toggleFullscreen()}
        className="h-full w-full object-contain"
      />

      {/* Name chip: bottom-left from sm up — full opacity at rest
          so the sharer is always identifiable, dropping hard on
          tile-hover so it never sits over what you're reading
          (hovering the chip itself keeps it readable; the ! beats
          group-hover). Below sm it parks top-left instead: the
          controls are always visible there and own the bottom
          corner — the two cannot share it. The visitor tag rides the
          chip when the sharer is anonymous. */}
      <span className="absolute top-2 left-2 flex max-w-[60%] items-baseline gap-1 truncate rounded-md bg-black/60 px-2.5 py-1 text-sm font-medium text-white transition-opacity group-hover:opacity-15 hover:opacity-100! sm:top-auto sm:bottom-2">
        <span className="truncate">{name}</span>
        {isVisitor && <VisitorTag className="text-white/70" />}
        {!connected && (
          <WifiOff
            className="size-3.5 shrink-0 text-amber-300"
            aria-label={t("room.live.watch.disconnectedSharer")}
          />
        )}
      </span>

      {/* Stats panel (top-right): an explicit toggle, so it stays put
          whether or not the tile is hovered — unlike the controls, it
          is a readout you watch, not a button you press. */}
      {isShowingStats && statsView && (
        <TileStatsPanel view={statsView} targetFps={share.targetFps} />
      )}

      {/* Controls, bottom-right. Below sm they are always visible
          and tappable — touch has no hover, and a hover-reveal
          overlay is an unreachable control there (the first tap
          lands on the video, so focus-within never fires either);
          narrow tiles wrap the row instead of clipping it. From sm
          up the overlay goes quiet: invisible (and click-through)
          until the tile is hovered or something inside is focused —
          the keyboard path stays open without a pointer. The slider
          holds a fixed width so the row never reflows (no layout
          shift). */}
      <div className="pointer-events-auto absolute right-2 bottom-2 flex flex-wrap items-center justify-end gap-1 rounded-lg bg-black/60 p-1 text-white opacity-100 backdrop-blur-sm transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100 sm:pointer-events-none sm:opacity-0 sm:flex-nowrap">
        {hasAudio && (
          <button
            type="button"
            aria-label={
              isMuted ? t("room.live.watch.unmute") : t("room.live.watch.mute")
            }
            title={
              isMuted ? t("room.live.watch.unmute") : t("room.live.watch.mute")
            }
            onClick={onToggleMuted}
            className={tileButtonClassName()}
          >
            {isMuted ? (
              <VolumeX className="size-4" aria-hidden />
            ) : (
              <Volume2 className="size-4" aria-hidden />
            )}
          </button>
        )}

        {!isStrip && hasAudio && (
          <input
            type="range"
            aria-label={t("room.live.watch.volume")}
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(event) => onVolumeChange(Number(event.target.value))}
            className="w-24 accent-primary"
          />
        )}

        {onTogglePin && (
          <button
            type="button"
            aria-label={
              pinned ? t("room.live.watch.unpin") : t("room.live.watch.pin")
            }
            aria-pressed={pinned}
            title={
              pinned ? t("room.live.watch.unpin") : t("room.live.watch.pin")
            }
            onClick={onTogglePin}
            className={tileButtonClassName()}
          >
            {pinned ? (
              <PinOff className="size-4" aria-hidden />
            ) : (
              <Pin className="size-4" aria-hidden />
            )}
          </button>
        )}

        {!isStrip && (
          <button
            type="button"
            aria-label={
              isFullscreen
                ? t("room.live.watch.exitFullscreen")
                : t("room.live.watch.fullscreen")
            }
            title={
              isFullscreen
                ? t("room.live.watch.exitFullscreen")
                : t("room.live.watch.fullscreen")
            }
            onClick={() => void toggleFullscreen()}
            className={tileButtonClassName()}
          >
            {isFullscreen ? (
              <Minimize className="size-4" aria-hidden />
            ) : (
              <Maximize className="size-4" aria-hidden />
            )}
          </button>
        )}

        {canPip && (
          <button
            type="button"
            aria-label={
              isPip ? t("room.live.watch.exitPip") : t("room.live.watch.pip")
            }
            title={
              isPip ? t("room.live.watch.exitPip") : t("room.live.watch.pip")
            }
            onClick={() => void togglePip()}
            className={tileButtonClassName()}
          >
            {isPip ? (
              <PictureInPicture className="size-4" aria-hidden />
            ) : (
              <PictureInPicture2 className="size-4" aria-hidden />
            )}
          </button>
        )}

        {share.readStats && !isStrip && (
          <button
            type="button"
            aria-label={t("room.live.watch.stats.toggle")}
            aria-pressed={prefs.isStatsOpen}
            title={t("room.live.watch.stats.toggle")}
            onClick={onToggleStats}
            className={tileButtonClassName()}
          >
            <Activity className="size-4" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
