import { useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { useSessionUser } from "../../auth";
import { CreateAccountForm } from "./CreateAccountForm";
import { NetworkCard } from "./NetworkCard";
import { OneTimePasswordCard } from "./OneTimePasswordCard";
import { RoomsTable } from "./RoomsTable";
import { UsersTable } from "./UsersTable";
import { useAdminSnapshot } from "./useAdminSnapshot";
import { useNetworkHistory } from "./useNetworkHistory";
import { VitalsCard } from "./VitalsCard";
import type { CreateAccountResponse } from "@amphi/shared/admin";

/**
 * The admin pane (3e): rooms and accounts at a glance, plus the only
 * account-creation path after first run. Read views poll; writes are
 * explicit buttons.
 */
export function AdminPage() {
  const { t } = useTranslation();
  const { isPending, user } = useSessionUser();
  const { snapshot, loadFailed, refresh } = useAdminSnapshot(
    user?.role === "admin",
  );
  const network = useNetworkHistory(user?.role === "admin");
  const [handOff, setHandOff] = useState<CreateAccountResponse | null>(null);

  if (isPending) {
    return <main className="w-full max-w-3xl">{t("admin.checking")}</main>;
  }

  if (user?.role !== "admin") {
    return (
      <main className="w-full max-w-3xl text-center">
        <h1 className="text-2xl font-semibold">{t("admin.title")}</h1>
        <p className="mt-3 text-neutral-400">{t("admin.notAuthorized")}</p>
        <p className="mt-6 text-sm">
          <Link to="/" className="text-primary-strong underline">
            {t("admin.back")}
          </Link>
        </p>
      </main>
    );
  }

  return (
    <main className="w-full max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">{t("admin.title")}</h1>
      <p className="mt-1 text-sm text-neutral-500">{t("admin.refreshes")}</p>

      {loadFailed && (
        <p role="alert" className="mt-4 text-sm text-red-400">
          {t("admin.errors.loadFailed")}
        </p>
      )}

      {snapshot?.vitals && <VitalsCard vitals={snapshot.vitals} className="mt-6" />}

      <NetworkCard
        history={network.history}
        window={network.window}
        onWindowChange={network.setWindow}
        loadFailed={network.loadFailed}
        className="mt-6"
      />

      <CreateAccountForm
        onCreated={(response) => {
          setHandOff(response);

          // The new account should be in the table now, not at the
          // next poll tick.
          void refresh();
        }}
        className="mt-6"
      />

      {handOff && (
        <OneTimePasswordCard
          handOff={handOff}
          onDismiss={() => setHandOff(null)}
          className="mt-6"
        />
      )}

      <RoomsTable rooms={snapshot?.rooms ?? null} className="mt-10" />
      <UsersTable
        users={snapshot?.users ?? null}
        onChanged={refresh}
        className="mt-10"
      />
    </main>
  );
}
