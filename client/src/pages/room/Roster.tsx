import { useTranslation } from "react-i18next";
import { Users, WifiOff } from "lucide-react";
import type { PeerView } from "@amphi/shared/protocol";
import { Popover } from "./Popover";
import { VisitorTag } from "./VisitorTag";

/**
 * The people in the room, behind one header button (D4): you first,
 * then everyone else, by name — zero footprint while closed, live
 * count on the button. The panel IS the roster; nothing else renders
 * it. Visitor tags (audit L3) ride every anonymous name — self
 * included — so an untagged name always means a server-guaranteed
 * account name.
 */
export function Roster({
  you,
  isSelfVisitor,
  peers,
}: {
  you: string;
  isSelfVisitor: boolean;
  peers: PeerView[];
}) {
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
          {you}{" "}
          {isSelfVisitor && <VisitorTag />}{" "}
          <span className="font-normal text-neutral-500">{t("room.live.you")}</span>
        </li>
        {peers.map((peer) => (
          <li key={peer.id} className="text-neutral-400">
            {peer.displayName}
            {peer.isVisitor && (
              <>
                {" "}
                <VisitorTag />
              </>
            )}
            {/* In the grace window (ROOM3): seat held, link gone — say
                so beside the name. (Self never gets the icon: own drops
                are the banner's story, ROOM4.) */}
            {!peer.connected && (
              <WifiOff
                className="ml-1 inline size-3.5 align-[-2px] text-amber-400"
                aria-label={t("room.live.rosterDisconnected")}
              />
            )}
          </li>
        ))}
      </ul>
    </Popover>
  );
}
