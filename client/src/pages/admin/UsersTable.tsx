import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AdminUserView } from "@amphi/shared/admin";
import {
  deleteAdminAccount,
  LastAdminError,
  setAdminAccountRole,
} from "../../api";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { UserRow } from "./UserRow";

/**
 * What the confirmation dialog is asking about; role changes and
 * deletion are both too consequential to fire off a single misclick.
 */
type PendingWrite =
  | { kind: "role"; user: AdminUserView; role: "admin" | "user" }
  | { kind: "delete"; user: AdminUserView };

/** Accounts with the two guarded writes: role changes and deletion. */
export function UsersTable({
  users,
  onChanged,
  className = "",
}: {
  users: AdminUserView[] | null;
  /** Repaint fetch the pane runs right after a write lands. */
  onChanged: () => Promise<void> | void;
  className?: string;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<"last-admin" | "unexpected" | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [pending, setPending] = useState<PendingWrite | null>(null);

  async function guarded(run: () => Promise<void>) {
    setError(null);
    setIsBusy(true);

    try {
      await run();
    } catch (err) {
      setError(err instanceof LastAdminError ? "last-admin" : "unexpected");
      setIsBusy(false);

      return;
    }

    // isBusy spans write + repaint, so the controls stay locked until
    // the fresh rows are on screen — that locked state is the write's
    // loading state. `refresh` swallows its own errors (loadFailed
    // flag); a failed repaint must not read as a failed write.
    await onChanged();
    setIsBusy(false);
  }

  function confirmPending() {
    if (!pending) return;

    const write = pending;
    setPending(null);
    void guarded(() =>
      write.kind === "role"
        ? setAdminAccountRole(write.user.id, write.role)
        : deleteAdminAccount(write.user.id),
    );
  }

  // Dialog copy for the pending write; username is interpolated so the
  // admin always sees exactly who they are about to change.
  const username = pending?.user.username ?? "";
  const isDelete = pending?.kind === "delete";
  const isPromote = pending?.kind === "role" && pending.role === "admin";
  const title = isDelete
    ? t("admin.confirm.deleteTitle", { username })
    : isPromote
      ? t("admin.confirm.promoteTitle", { username })
      : t("admin.confirm.demoteTitle", { username });
  const body = isDelete
    ? t("admin.confirm.deleteBody")
    : isPromote
      ? t("admin.confirm.promoteBody")
      : t("admin.confirm.demoteBody");
  const confirmLabel = isDelete
    ? t("admin.confirm.deleteConfirm")
    : isPromote
      ? t("admin.promote")
      : t("admin.demote");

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
                  setPending({ kind: "role", user: target, role })
                }
                onDelete={(target) =>
                  setPending({ kind: "delete", user: target })
                }
              />
            ))}
          </tbody>
        </table>
      )}

      {pending && (
        <ConfirmDialog
          title={title}
          body={body}
          confirmLabel={confirmLabel}
          cancelLabel={t("admin.confirm.cancel")}
          isDanger={isDelete}
          onConfirm={confirmPending}
          onCancel={() => setPending(null)}
        />
      )}
    </section>
  );
}
