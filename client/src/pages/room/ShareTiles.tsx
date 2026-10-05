import { useTranslation } from "react-i18next";
import type { PeerId } from "@amphi/shared/protocol";
import type { WatchedShare } from "../../media/watchClient";
import { ShareTile } from "./ShareTile";
import { tileGrid } from "./tileLayout";

/** Every live share in the room, one tile per sharer, in the squarest grid. */
export function ShareTiles({
  shares,
  nameOf,
}: {
  shares: readonly WatchedShare[];
  nameOf: (peerId: PeerId) => string;
}) {
  const { t } = useTranslation();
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
        />
      ))}
    </div>
  );
}
