import { useTranslation } from "react-i18next";
import { Users } from "lucide-react";
import type { PeerView } from "@amphi/shared/protocol";
import { Popover } from "./Popover";

/**
 * The people in the room, behind one header button (D4): you first,
 * then everyone else, by name — zero footprint while closed, live
 * count on the button. The panel IS the roster; nothing else renders
 * it.
 */
export function Roster({ you, peers }: { you: string; peers: PeerView[] }) {
  const { t } = useTranslation();

  return (
    <Popover
      label={t("room.live.roster")}
      buttonContent={
        <>
          <Users className="size-4" aria-hidden />
          <span className="tabular-nums">{peers.length + 1}</span>
        </>
      }
      panelClassName="w-56"
    >
      <ul className="flex flex-col gap-1">
        <li className="font-medium text-neutral-200">
          {you} <span className="font-normal text-neutral-500">{t("room.live.you")}</span>
        </li>
        {peers.map((peer) => (
          <li key={peer.id} className="text-neutral-400">
            {peer.displayName}
          </li>
        ))}
      </ul>
    </Popover>
  );
}
