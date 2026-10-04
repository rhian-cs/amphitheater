import { useTranslation } from "react-i18next";
import type { AdminRoomView } from "@amphi/shared/admin";
import { RoomRow } from "./RoomRow";

/** Rooms with lifecycle + occupancy; newest first (server-sorted). */
export function RoomsTable({
  rooms,
  className = "",
}: {
  rooms: AdminRoomView[] | null;
  className?: string;
}) {
  const { t } = useTranslation();

  return (
    <section aria-label={t("admin.rooms")} className={className}>
      <h2 className="text-lg font-semibold">{t("admin.rooms")}</h2>

      {rooms === null ? (
        <p className="mt-2 text-sm text-neutral-500">{t("admin.loading")}</p>
      ) : rooms.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-500">{t("admin.roomsEmpty")}</p>
      ) : (
        <table className="mt-2 w-full text-left text-sm">
          <thead className="text-neutral-500">
            <tr>
              <th scope="col" className="py-1 pr-4 font-medium">
                {t("admin.room.id")}
              </th>
              <th scope="col" className="py-1 pr-4 font-medium">
                {t("admin.room.created")}
              </th>
              <th scope="col" className="py-1 pr-4 font-medium">
                {t("admin.room.expires")}
              </th>
              <th scope="col" className="py-1 font-medium">
                {t("admin.room.peers")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((room) => (
              <RoomRow key={room.id} room={room} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
