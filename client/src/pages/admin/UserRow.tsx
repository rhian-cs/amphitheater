import { useTranslation } from "react-i18next";
import type { AdminUserView } from "@amphi/shared/admin";
import { KebabMenu } from "../../components/KebabMenu";
import { formatTimestamp } from "./format";

/** One account; writes are intents until the table confirms them. */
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
        <KebabMenu
          ariaLabel={t("admin.userMenu", { username: user.username })}
          isDisabled={isBusy}
          items={[
            {
              key: "role",
              label: t(isAdmin ? "admin.demote" : "admin.promote"),
            },
            { key: "delete", label: t("admin.delete"), isDanger: true },
          ]}
          onSelect={(key) => {
            if (key === "role") onSetRole(user, isAdmin ? "user" : "admin");
            if (key === "delete") onDelete(user);
          }}
        />
      </td>
    </tr>
  );
}
