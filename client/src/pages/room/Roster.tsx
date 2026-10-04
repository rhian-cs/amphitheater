import { useTranslation } from "react-i18next";
import type { PeerView } from "@amphi/shared/protocol";

/** The people in the room: you first, then everyone else, by name. */
export function Roster({ you, peers }: { you: string; peers: PeerView[] }) {
  const { t } = useTranslation();

  return (
    <section className="mt-6" aria-label={t("room.live.roster")}>
      <p className="text-sm uppercase tracking-wide text-neutral-500">
        {t("room.live.roster")} ({peers.length + 1})
      </p>
      <ul className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <li className="font-medium text-neutral-200">
          {you} {t("room.live.you")}
        </li>
        {peers.map((peer) => (
          <li key={peer.id} className="text-neutral-400">
            {peer.displayName}
          </li>
        ))}
      </ul>
    </section>
  );
}
