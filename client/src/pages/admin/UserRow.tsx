import { useTranslation } from "react-i18next";
import type { AdminUserView } from "@amphi/shared/admin";
import { formatTimestamp } from "./format";

/** One account; the guarded writes are callbacks, errors surface above. */
export function UserRow({
  user,
  isBusy,
  onSetRole,
  onDelete,
}: {
  user: AdminUserView;
  isBusy: boolean;
  onSetRole: (user: AdminUserView, role: "admin" | "user") => void;
  onDelete: (user: AdminUserView) => void;
}) {
  const { t } = useTranslation();
  const isAdmin = user.role === "admin";

  return (
    <tr className="border-t border-neutral-800">
      <td className="py-1.5 pr-4">{user.username}</td>
      <td className="py-1.5 pr-4">
        {t(isAdmin ? "admin.role.admin" : "admin.role.user")}
      </td>
      <td className="py-1.5 pr-4">{formatTimestamp(user.createdAt)}</td>
      <td className="py-1.5">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onSetRole(user, isAdmin ? "user" : "admin")}
          className="mr-3 text-amber-300 underline disabled:opacity-50"
        >
          {t(isAdmin ? "admin.demote" : "admin.promote")}
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onDelete(user)}
          className="text-red-400 underline disabled:opacity-50"
        >
          {t("admin.delete")}
        </button>
      </td>
    </tr>
  );
}
