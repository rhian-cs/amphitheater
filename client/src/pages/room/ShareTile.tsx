import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { WatchedShare } from "../../media/watchClient";
import { useShareVideo } from "./useShareVideo";
import { useTileAudio } from "./useTileAudio";
import { useTileFullscreen } from "./useTileFullscreen";
import { useTilePip } from "./useTilePip";

/**
 * One sharer's tile: their screen video (with any screen audio riding
 * the same element), name, and per-stream controls. Element behaviors
 * live in the useTile* hooks next door; this file is layout + wiring.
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
      className="overflow-hidden rounded-lg border border-neutral-700 bg-black"
    >
      <video
        ref={videoRef}
        muted
        autoPlay
        playsInline
        aria-label={t("room.live.watch.tileLabel", { name })}
        // Double-click to fullscreen is the every-video-player
        // convention. Scoped to the video surface so caption-bar
        // clicks stay single-purpose; the button stays the keyboard
        // path (double-click is pointer-only).
        onDoubleClick={() => void toggleFullscreen()}
        className="aspect-video w-full object-contain"
      />
      <div className="flex items-center justify-between gap-3 border-t border-neutral-700 bg-neutral-900 px-3 py-2 text-sm">
        <span className="truncate font-medium text-neutral-200">{name}</span>
        <div className="flex items-center gap-2">
          {onTogglePin && (
            <button
              type="button"
              aria-pressed={pinned}
              onClick={onTogglePin}
              className="rounded px-2 py-1 text-neutral-300 hover:bg-neutral-800"
            >
              {pinned ? t("room.live.watch.unpin") : t("room.live.watch.pin")}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMuted((current) => !current)}
            className="rounded px-2 py-1 text-neutral-300 hover:bg-neutral-800"
          >
            {muted ? t("room.live.watch.unmute") : t("room.live.watch.mute")}
          </button>
          <input
            type="range"
            aria-label={t("room.live.watch.volume")}
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
            className="w-20 accent-blue-500"
          />
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="rounded px-2 py-1 text-neutral-300 hover:bg-neutral-800"
          >
            {isFullscreen
              ? t("room.live.watch.exitFullscreen")
              : t("room.live.watch.fullscreen")}
          </button>
          {canPip && (
            <button
              type="button"
              onClick={() => void togglePip()}
              className="rounded px-2 py-1 text-neutral-300 hover:bg-neutral-800"
            >
              {isPip ? t("room.live.watch.exitPip") : t("room.live.watch.pip")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
