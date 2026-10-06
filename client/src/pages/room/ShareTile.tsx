import { useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Maximize,
  Minimize,
  PictureInPicture,
  PictureInPicture2,
  Pin,
  PinOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { WatchedShare } from "../../media/watchClient";
import { useShareVideo } from "./useShareVideo";
import { useTileAudio } from "./useTileAudio";
import { useTileFullscreen } from "./useTileFullscreen";
import { useTilePip } from "./useTilePip";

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
 */
export function ShareTile({
  share,
  name,
  pinned = false,
  onTogglePin,
}: {
  share: WatchedShare;
  name: string;
  /** True while this tile holds the stage (pinned/spotlight). */
  pinned?: boolean;
  /** Provide to show the pin control; the parent owns pin state. */
  onTogglePin?: () => void;
}) {
  const { t } = useTranslation();
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useShareVideo(videoRef, share);
  const { muted, volume, setMuted, setVolume } = useTileAudio(videoRef);
  const { isFullscreen, toggle: toggleFullscreen } = useTileFullscreen(boxRef);
  const { canPip, isPip, toggle: togglePip } = useTilePip(videoRef);

  return (
    <div
      ref={boxRef}
      className="group relative h-full w-full overflow-hidden rounded-lg border border-neutral-700 bg-black"
    >
      <video
        ref={videoRef}
        muted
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

      {/* Name chip, bottom-left: full opacity at rest so the sharer
          is always identifiable; on tile-hover it drops hard so it
          never sits over what you're reading. Hovering the chip
          itself keeps it readable (the ! beats group-hover). */}
      <span className="absolute bottom-2 left-2 max-w-[60%] truncate rounded-md bg-black/60 px-2.5 py-1 text-sm font-medium text-white transition-opacity group-hover:opacity-15 hover:opacity-100!">
        {name}
      </span>

      {/* Controls, bottom-right: invisible (and click-through) until
          the tile is hovered or something inside is focused — the
          keyboard path stays open without a pointer. */}
      <div className="pointer-events-none absolute right-2 bottom-2 flex items-center gap-1 rounded-lg bg-black/60 p-1 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100">
        {onTogglePin && (
          <button
            type="button"
            aria-label={pinned ? t("room.live.watch.unpin") : t("room.live.watch.pin")}
            aria-pressed={pinned}
            title={pinned ? t("room.live.watch.unpin") : t("room.live.watch.pin")}
            onClick={onTogglePin}
            className={tileButtonClassName()}
          >
            {pinned ? <PinOff className="size-4" aria-hidden /> : <Pin className="size-4" aria-hidden />}
          </button>
        )}

        <div className="group/vol flex items-center">
          <button
            type="button"
            aria-label={muted ? t("room.live.watch.unmute") : t("room.live.watch.mute")}
            title={muted ? t("room.live.watch.unmute") : t("room.live.watch.mute")}
            onClick={() => setMuted((current) => !current)}
            className={tileButtonClassName()}
          >
            {muted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
          </button>
          {/* Compact by default; expands from the mute button on
              hover/focus of the volume pair. */}
          <input
            type="range"
            aria-label={t("room.live.watch.volume")}
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
            className="w-0 opacity-0 transition-all duration-150 group-focus-within/vol:ml-1 group-focus-within/vol:w-20 group-focus-within/vol:opacity-100 group-hover/vol:ml-1 group-hover/vol:w-20 group-hover/vol:opacity-100 accent-primary"
          />
        </div>

        <button
          type="button"
          aria-label={isFullscreen ? t("room.live.watch.exitFullscreen") : t("room.live.watch.fullscreen")}
          title={isFullscreen ? t("room.live.watch.exitFullscreen") : t("room.live.watch.fullscreen")}
          onClick={() => void toggleFullscreen()}
          className={tileButtonClassName()}
        >
          {isFullscreen ? <Minimize className="size-4" aria-hidden /> : <Maximize className="size-4" aria-hidden />}
        </button>

        {canPip && (
          <button
            type="button"
            aria-label={isPip ? t("room.live.watch.exitPip") : t("room.live.watch.pip")}
            title={isPip ? t("room.live.watch.exitPip") : t("room.live.watch.pip")}
            onClick={() => void togglePip()}
            className={tileButtonClassName()}
          >
            {isPip ? <PictureInPicture className="size-4" aria-hidden /> : <PictureInPicture2 className="size-4" aria-hidden />}
          </button>
        )}
      </div>
    </div>
  );
}
