import { useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import type { PeerId } from "@amphi/shared/protocol";
import type { WatchedShare } from "../../media/watchClient";
import type { LiveShare } from "../../media/useScreenShares";
import { SelfTile } from "./SelfTile";
import { ShareTile } from "./ShareTile";
import { tileGrid } from "./tileLayout";
import type { RoomTilePrefs } from "./useRoomTilePrefs";

/**
 * Every live share in the room, one tile per share — including
 * YOUR OWN: the sharer's local streams ride as veiled SelfTiles in
 * the same layout (review round 2: they're "just another stream",
 * dimmed and labelled, instead of a special-case corner widget). Since
 * v7 a sharer may run several streams; each is its own tile —
 * watched or own — under the same name. The default is the squarest
 * grid filling the stage;
 * pinning (viewer-local, any NUMBER of shares) gives the pinned set
 * the stage as an equal-space grid and collapses the rest — the self
 * tile included — into a strip. Pinning a lone share is allowed on
 * purpose: it stays big when somebody else starts sharing later.
 *
 * The strip is a container query, not a media query: it measures the
 * stage (`@container` below), so it flips side → bottom at ~900px of
 * ACTUAL stage regardless of viewport chrome.
 */
export function ShareTiles({
  shares,
  nameOf,
  tilePrefs,
  selfStreams = [],
  onStopShare,
}: {
  shares: readonly WatchedShare[];
  nameOf: (peerId: PeerId) => {
    name: string;
    isVisitor: boolean;
    /** False while the sharer rides out the grace window (ROOM5). */
    connected?: boolean;
  };
  /** Per-stream mute, volume, and stats-open state (owned by RoomLive). */
  tilePrefs: RoomTilePrefs;
  /** This peer's own live shares, in start order — one SelfTile each. */
  selfStreams?: readonly LiveShare[];
  /** Ends one of this peer's own streams by id — the tiles' Stop
   * buttons. Omit for a read-only layout (no buttons). */
  onStopShare?: (shareId: string) => void;
}) {
  const { t } = useTranslation();
  // Pins are per share (v7): a sharer's two streams pin apart, and
  // the name/connected chip stays per sharer (`nameOf(share.peerId)`).
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);

  // Pins are re-derived against the live shares every render, so a
  // pinned share stopping drops just that pin and the survivors keep
  // the stage — no stale pin can outlive its share. (The self tile is
  // never pinnable, so it never holds the stage.)
  const pinnedShares = shares.filter((share) =>
    pinnedIds.includes(share.shareId),
  );
  const rest = shares.filter(
    (share) => !pinnedIds.includes(share.shareId),
  );

  const togglePin = (shareId: string): void =>
    setPinnedIds((current) =>
      current.includes(shareId)
        ? current.filter((id) => id !== shareId)
        : [...current, shareId],
    );

  // One watched tile wired to its lifted preferences — shared across
  // grid, stage, and strip so remounting between slots keeps mute,
  // volume, and stats state intact.
  const shareTile = (
    share: WatchedShare,
    slot: { pinned?: boolean; variant?: "stage" | "strip" } = {},
  ): ReactElement => (
    <ShareTile
      key={share.shareId}
      share={share}
      {...nameOf(share.peerId)}
      pinned={slot.pinned}
      variant={slot.variant}
      onTogglePin={() => togglePin(share.shareId)}
      prefs={tilePrefs.forShare(share.shareId)}
      onToggleMuted={() => tilePrefs.toggleMuted(share.shareId)}
      onVolumeChange={(volume) => tilePrefs.setVolume(share.shareId, volume)}
      onAutoplayBlocked={() => tilePrefs.mute(share.shareId)}
      onToggleStats={() => tilePrefs.toggleStats(share.shareId)}
    />
  );

  // One mirror per own stream, Stop button and all — the ordinal is
  // its position among them, so the tiles read apart when several.
  const selfTile = (self: LiveShare, index: number): ReactElement => (
    <SelfTile
      key={self.shareId}
      stream={self.stream}
      source={self.source}
      ordinal={index + 1}
      total={selfStreams.length}
      onStop={onStopShare ? () => onStopShare(self.shareId) : undefined}
    />
  );

  if (pinnedShares.length > 0) {
    const stripHasTiles = rest.length > 0 || selfStreams.length > 0;
    const { columns } = tileGrid(pinnedShares.length);

    return (
      <div
        role="list"
        aria-label={t("room.live.watch.listLabel")}
        className="@container flex h-full min-h-0 flex-col text-left"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-2 @min-[900px]:flex-row">
          <div className="min-h-0 min-w-0 flex-1">
            <div
              className="grid h-full auto-rows-fr gap-2"
              style={{
                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              }}
            >
              {pinnedShares.map((share) => shareTile(share, { pinned: true }))}
            </div>
          </div>
          {stripHasTiles && (
            <div className="flex shrink-0 gap-2 overflow-x-auto pb-1 @min-[900px]:w-56 @min-[900px]:flex-col @min-[900px]:overflow-x-hidden @min-[900px]:overflow-y-auto @min-[900px]:pb-0">
              {rest.map((share) => (
                <div
                  key={share.shareId}
                  className="aspect-video w-64 shrink-0 @min-[900px]:w-full"
                >
                  {shareTile(share, { variant: "strip" })}
                </div>
              ))}
              {selfStreams.map((self, index) => (
                <div
                  key={self.shareId}
                  className="aspect-video w-64 shrink-0 @min-[900px]:w-full"
                >
                  {selfTile(self, index)}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const { columns } = tileGrid(shares.length + selfStreams.length);

  return (
    <div
      role="list"
      aria-label={t("room.live.watch.listLabel")}
      className="grid h-full auto-rows-fr gap-2 text-left"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {shares.map((share) => shareTile(share))}
      {selfStreams.map((self, index) => selfTile(self, index))}
    </div>
  );
}
