import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { PeerId } from "@amphi/shared/protocol";
import type { WatchedShare } from "../../media/watchClient";
import { SelfTile } from "./SelfTile";
import { ShareTile } from "./ShareTile";
import { tileGrid } from "./tileLayout";

/**
 * Every live share in the room, one tile per sharer — including
 * YOUR OWN: the sharer's local stream rides as a veiled SelfTile in
 * the same layout (review round 2: it's "just another stream", dimmed
 * and labelled, instead of a special-case corner widget). The default
 * is the squarest grid filling the stage; pinning one share
 * (viewer-local choice) gives it the stage and collapses the rest —
 * the self tile included — into a strip. Pinning a lone share is
 * allowed on purpose: it stays big when somebody else starts sharing
 * later.
 *
 * The strip is a container query, not a media query: it measures the
 * stage (`@container` below), so it flips side → bottom at ~900px of
 * ACTUAL stage regardless of viewport chrome.
 */
export function ShareTiles({
  shares,
  nameOf,
  selfStream = null,
}: {
  shares: readonly WatchedShare[];
  nameOf: (peerId: PeerId) => {
    name: string;
    isVisitor: boolean;
    /** False while the sharer rides out the grace window (ROOM5). */
    connected?: boolean;
  };
  /** This peer's own live share, if sharing — rendered as a SelfTile. */
  selfStream?: MediaStream | null;
}) {
  const { t } = useTranslation();
  const [pinnedId, setPinnedId] = useState<PeerId | null>(null);

  // A pinned sharer stopping just falls back to the grid — no stale
  // pin can outlive its share. (The self tile is never pinnable, so
  // it never holds the stage alone.)
  const pinned = shares.find((share) => share.peerId === pinnedId) ?? null;
  const rest = pinned
    ? shares.filter((share) => share.peerId !== pinned.peerId)
    : shares;

  const togglePin = (peerId: PeerId): void =>
    setPinnedId((current) => (current === peerId ? null : peerId));

  if (pinned) {
    const stripHasTiles = rest.length > 0 || selfStream !== null;

    return (
      <div
        role="list"
        aria-label={t("room.live.watch.listLabel")}
        className="@container flex h-full min-h-0 flex-col text-left"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-2 @min-[900px]:flex-row">
          <div className="min-h-0 min-w-0 flex-1">
            <ShareTile
              share={pinned}
              {...nameOf(pinned.peerId)}
              pinned
              onTogglePin={() => togglePin(pinned.peerId)}
            />
          </div>
          {stripHasTiles && (
            <div className="flex shrink-0 gap-2 overflow-x-auto pb-1 @min-[900px]:w-56 @min-[900px]:flex-col @min-[900px]:overflow-x-hidden @min-[900px]:overflow-y-auto @min-[900px]:pb-0">
              {rest.map((share) => (
                <div
                  key={share.peerId}
                  className="aspect-video w-64 shrink-0 @min-[900px]:w-full"
                >
                  <ShareTile
                    share={share}
                    {...nameOf(share.peerId)}
                    onTogglePin={() => togglePin(share.peerId)}
                  />
                </div>
              ))}
              {selfStream && (
                <div className="aspect-video w-64 shrink-0 @min-[900px]:w-full">
                  <SelfTile stream={selfStream} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  const { columns } = tileGrid(shares.length + (selfStream ? 1 : 0));

  return (
    <div
      role="list"
      aria-label={t("room.live.watch.listLabel")}
      className="grid h-full auto-rows-fr gap-2 text-left"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {shares.map((share) => (
        <ShareTile
          key={share.peerId}
          share={share}
          {...nameOf(share.peerId)}
          onTogglePin={() => togglePin(share.peerId)}
        />
      ))}
      {selfStream && <SelfTile stream={selfStream} />}
    </div>
  );
}
