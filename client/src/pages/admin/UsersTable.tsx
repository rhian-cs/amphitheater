import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AdminUserView } from "@amphi/shared/admin";
import {
  deleteAdminAccount,
  LastAdminError,
  setAdminAccountRole,
} from "../../api";
import { UserRow } from "./UserRow";

/** Accounts with the two guarded writes: role changes and deletion. */
export function UsersTable({
  users,
  className = "",
}: {
  users: AdminUserView[] | null;
  className?: string;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<"last-admin" | "unexpected" | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  async function guarded(run: () => Promise<void>) {
    setError(null);
    setIsBusy(true);

    try {
      await run();
    } catch (err) {
      setError(err instanceof LastAdminError ? "last-admin" : "unexpected");
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <section aria-label={t("admin.accounts")} className={className}>
      <h2 className="text-lg font-semibold">{t("admin.accounts")}</h2>

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {t(
            error === "last-admin"
              ? "admin.errors.lastAdmin"
              : "admin.errors.unexpected",
          )}
        </p>
      )}

      {users === null ? (
        <p className="mt-2 text-sm text-neutral-500">{t("admin.loading")}</p>
      ) : (
        <table className="mt-2 w-full text-left text-sm">
          <thead className="text-neutral-500">
            <tr>
              <th scope="col" className="py-1 pr-4 font-medium">
                {t("admin.account.username")}
              </th>
              <th scope="col" className="py-1 pr-4 font-medium">
                {t("admin.account.role")}
              </th>
              <th scope="col" className="py-1 pr-4 font-medium">
                {t("admin.account.created")}
              </th>
              <th scope="col" className="py-1 font-medium">
                {t("admin.account.actions")}
              </th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <UserRow
                key={user.id}
                user={user}
                isBusy={isBusy}
                onSetRole={(target, role) =>
                  void guarded(() => setAdminAccountRole(target.id, role))
                }
                onDelete={(target) =>
                  void guarded(() => deleteAdminAccount(target.id))
                }
              />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
