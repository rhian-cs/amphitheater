import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { WatchedShare } from "../../media/watchClient";

/**
 * jsdom has no MediaStream constructor; tests render tiles without a
 * real stream, and real browsers always take the first branch.
 */
function toStream(tracks: MediaStreamTrack[]): MediaStream | undefined {
  return typeof MediaStream === "function"
    ? new MediaStream(tracks)
    : undefined;
}

/**
 * One sharer's tile: their screen video (with any screen audio riding
 * the same element), name, and per-stream controls. Audio starts
 * MUTED on purpose — browsers block unmuted autoplay without a
 * gesture, and surprise screen audio is rude anyway.
 */
export function ShareTile({
  share,
  name,
}: {
  share: WatchedShare;
  name: string;
}) {
  const { t } = useTranslation();
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const tracks = [share.video, share.audio].filter(
    (track): track is MediaStreamTrack => track !== undefined,
  );

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = toStream(tracks) ?? null;
    }
    // Tracks arrive as each consumer lands, so this re-runs per change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share.video, share.audio]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
      videoRef.current.volume = volume;
    }
  }, [muted, volume]);

  // Fullscreen is on the container so the caption bar comes along.
  useEffect(() => {
    const sync = () =>
      setIsFullscreen(document.fullscreenElement === boxRef.current);

    document.addEventListener("fullscreenchange", sync);

    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  async function toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await boxRef.current?.requestFullscreen();
      }
    } catch {
      // Denied (iframe policy, vendor quirk) — the tile just stays put.
    }
  }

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
        className="aspect-video w-full object-contain"
      />
      <div className="flex items-center justify-between gap-3 border-t border-neutral-700 bg-neutral-900 px-3 py-2 text-sm">
        <span className="truncate font-medium text-neutral-200">{name}</span>
        <div className="flex items-center gap-2">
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
        </div>
      </div>
    </div>
  );
}
