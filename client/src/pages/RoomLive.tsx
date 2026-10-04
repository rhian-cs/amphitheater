import { useTranslation } from "react-i18next";
import type { PeerView, RoomView } from "@amphi/shared";
import { useRoomSocket, type EndedReason, type RoomConnection } from "../useRoomSocket";

/** Ended reasons → copy keys: codes at the logic layer, prose at render. */
const ENDED_COPY_KEYS = {
  "connection-lost": "room.live.ended.connectionLost",
  "protocol-mismatch": "room.live.ended.protocolMismatch",
  "room-full": "room.live.ended.roomFull",
  "room-not-found": "room.live.ended.roomNotFound",
  "invalid-message": "room.live.ended.invalidMessage",
} as const satisfies Record<EndedReason, string>;

/** RoomLive: the room exists (REST checked) — now live in it via ws. */
export function RoomLive({ room }: { room: RoomView }) {
  const connection = useRoomSocket(room.id);

  return (
    <main className="w-full max-w-3xl text-center">
      <p className="font-mono text-sm text-neutral-500">{room.id}</p>
      <RoomStatus connection={connection} />
    </main>
  );
}

/** Presentational: one component per connection phase (tested directly). */
export function RoomStatus({ connection }: { connection: RoomConnection }) {
  const { t } = useTranslation();

  switch (connection.phase) {
    case "connecting":
      return (
        <p className="mt-6 animate-pulse text-neutral-400">
          {t("room.live.connecting")}
        </p>
      );
    case "joined":
      return <JoinedRoom peers={connection.peers} />;
    case "ended":
      return (
        <p role="alert" className="mt-6 text-red-400">
          {t(ENDED_COPY_KEYS[connection.reason])}
        </p>
      );
  }
}

function JoinedRoom({ peers }: { peers: PeerView[] }) {
  const { t } = useTranslation();

  // welcome.peers excludes you — the count people expect includes them.
  const total = peers.length + 1;

  return (
    <>
      <p className="mt-6 text-neutral-300">
        {t("room.live.presence", { count: total })}
      </p>
      <h1 className="mt-2 flex items-center justify-center gap-3 text-xl font-semibold">
        <span className="size-2.5 animate-pulse rounded-full bg-amber-400" />
        {t("room.waiting.title")}
      </h1>
      <p className="mt-3 text-neutral-400">{t("room.waiting.body")}</p>
    </>
  );
}
