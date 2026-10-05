import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { PeerId } from "@amphi/shared/protocol";
import type { WatchedShare } from "../../media/watchClient";
import { ShareTile } from "./ShareTile";
import { tileGrid } from "./tileLayout";

/**
 * Every live share in the room, one tile per sharer. The default is
 * the squarest grid; pinning one share (viewer-local choice) gives it
 * the stage and collapses the rest into a strip. Pinning a lone share
 * is allowed on purpose — it stays big when somebody else starts
 * sharing later.
 */
export function ShareTiles({
  shares,
  nameOf,
}: {
  shares: readonly WatchedShare[];
  nameOf: (peerId: PeerId) => string;
}) {
  const { t } = useTranslation();
  const [pinnedId, setPinnedId] = useState<PeerId | null>(null);

  // A pinned sharer stopping just falls back to the grid — no stale
  // pin can outlive its share.
  const pinned = shares.find((share) => share.peerId === pinnedId) ?? null;
  const rest = pinned
    ? shares.filter((share) => share.peerId !== pinned.peerId)
    : shares;

  const togglePin = (peerId: PeerId): void =>
    setPinnedId((current) => (current === peerId ? null : peerId));

  if (pinned) {
    return (
      <div
        role="list"
        aria-label={t("room.live.watch.listLabel")}
        className="mt-6 flex flex-col gap-3 text-left"
      >
        <div className="min-h-0 flex-1">
          <ShareTile
            share={pinned}
            name={nameOf(pinned.peerId)}
            pinned
            onTogglePin={() => togglePin(pinned.peerId)}
          />
        </div>
        {rest.length > 0 && (
          <div className="flex gap-3 overflow-x-auto pb-1">
            {rest.map((share) => (
              <div key={share.peerId} className="w-64 shrink-0">
                <ShareTile
                  share={share}
                  name={nameOf(share.peerId)}
                  onTogglePin={() => togglePin(share.peerId)}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const { columns } = tileGrid(shares.length);

  return (
    <div
      role="list"
      aria-label={t("room.live.watch.listLabel")}
      className="mt-6 grid gap-4 text-left"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {shares.map((share) => (
        <ShareTile
          key={share.peerId}
          share={share}
          name={nameOf(share.peerId)}
          onTogglePin={() => togglePin(share.peerId)}
        />
      ))}
    </div>
  );
}
