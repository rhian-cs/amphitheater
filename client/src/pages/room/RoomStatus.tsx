import { useTranslation } from "react-i18next";
import type { PeerView } from "@amphi/shared/protocol";
import type { EndedReason, RoomConnection } from "../../useRoomSocket";
import { RenameForm } from "./RenameForm";
import { Roster } from "./Roster";

/** Ended reasons → copy keys: codes at the logic layer, prose at render.
 *
 * The four media codes are connection-ending only in type space today
 * (this client sends no media messages yet); 4b's client splits
 * request-scoped media errors from connection-ending ones. */
const ENDED_COPY_KEYS = {
  "connection-lost": "room.live.ended.connectionLost",
  "protocol-mismatch": "room.live.ended.protocolMismatch",
  "room-full": "room.live.ended.roomFull",
  "room-not-found": "room.live.ended.roomNotFound",
  "invalid-message": "room.live.ended.invalidMessage",
  "rate-limited": "room.live.ended.rateLimited",
  "unknown-transport": "room.live.ended.mediaFailed",
  "unknown-producer": "room.live.ended.mediaFailed",
  "already-shared": "room.live.ended.alreadyShared",
  "media-failed": "room.live.ended.mediaFailed",
} as const satisfies Record<EndedReason, string>;

/** Presentational: one component per connection phase (tested directly). */
export function RoomStatus({
  connection,
  rename,
}: {
  connection: RoomConnection;
  rename: (displayName: string) => void;
}) {
  const { t } = useTranslation();

  switch (connection.phase) {
    case "connecting":
      return (
        <p className="mt-6 animate-pulse text-neutral-400">
          {t("room.live.connecting")}
        </p>
      );
    case "joined":
      return (
        <JoinedRoom
          you={connection.yourName}
          peers={connection.peers}
          rename={rename}
        />
      );
    case "ended":
      return (
        <p role="alert" className="mt-6 text-red-400">
          {t(ENDED_COPY_KEYS[connection.reason])}
        </p>
      );
  }
}

function JoinedRoom({
  you,
  peers,
  rename,
}: {
  you: string;
  peers: PeerView[];
  rename: (displayName: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <Roster you={you} peers={peers} />
      <h1 className="mt-2 flex items-center justify-center gap-3 text-xl font-semibold">
        <span className="size-2.5 animate-pulse rounded-full bg-amber-400" />
        {t("room.waiting.title")}
      </h1>
      <p className="mt-3 text-neutral-400">{t("room.waiting.body")}</p>
      <RenameForm currentName={you} onRename={rename} />
    </>
  );
}
