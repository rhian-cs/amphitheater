import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Check, X } from "lucide-react";
import {
  clearInstance,
  connectInstance,
  currentInstanceOrigin,
  forgetInstance,
  isInsecureInstanceOrigin,
  listInstances,
  normalizeInstanceUrl,
  type HealthVerdict,
} from "../instance";
import { ConfirmDialog } from "../components/ConfirmDialog";

/** Why the add form refused, in the order the checks run. */
export type AddError = "invalid" | "unreachable" | "notAmphitheater";

const VERDICT_TO_ADD_ERROR: Record<Exclude<HealthVerdict, "ok">, AddError> = {
  unreachable: "unreachable",
  notAmphitheater: "notAmphitheater",
};

/**
 * One saved instance (D3 shape): inert text — the row never teleports
 * on click — plus a read-only current marker, a Connect button that
 * runs the probe → commit dance, and a remove ✕ that asks first.
 */
function InstanceRow({
  origin,
  isCurrent,
  phase,
  onConnect,
  onRemoveRequest,
}: {
  origin: string;
  isCurrent: boolean;
  phase: "checking" | "bad" | null;
  onConnect: (origin: string) => void;
  onRemoveRequest: (origin: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <li className="flex items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-900/60 px-3 py-2">
      <span
        className="min-w-0 flex-1 truncate text-left text-sm text-neutral-200"
        title={origin}
      >
        {origin}
        {phase === "checking" && (
          <span className="ml-2 animate-pulse text-xs text-neutral-500">
            {t("picker.connecting")}
          </span>
        )}
        {phase === "bad" && (
          <span className="ml-2 text-xs text-red-400">
            {t("picker.rowUnreachable")}
          </span>
        )}
      </span>

      {isCurrent && (
        <span className="flex shrink-0 items-center gap-1 text-xs text-primary-strong">
          <Check className="size-3.5" aria-hidden />
          {t("picker.current")}
        </span>
      )}

      <button
        type="button"
        onClick={() => onConnect(origin)}
        disabled={phase === "checking"}
        className="shrink-0 rounded-full border border-neutral-700 px-3 py-1 text-xs text-neutral-300 transition hover:border-primary hover:text-primary-strong disabled:opacity-50"
      >
        {t("picker.connect")}
      </button>

      <button
        type="button"
        aria-label={t("picker.remove", { origin })}
        onClick={() => onRemoveRequest(origin)}
        disabled={phase === "checking"}
        className="shrink-0 rounded p-1 text-neutral-600 transition hover:bg-neutral-800 hover:text-red-400 disabled:opacity-50"
      >
        <X className="size-4" aria-hidden />
      </button>
    </li>
  );
}

/** The saved-instance list — MRU order is the storage layer's job. */
function SavedList({
  instances,
  currentOrigin,
  checking,
  badRow,
  onConnect,
  onRemoveRequest,
}: {
  instances: string[];
  currentOrigin: string;
  checking: string | null;
  badRow: string | null;
  onConnect: (origin: string) => void;
  onRemoveRequest: (origin: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <div>
      <p className="text-left text-xs font-medium uppercase tracking-wide text-neutral-500">
        {t("picker.listHeading")}
      </p>

      <ul className="mt-2 space-y-1">
        {instances.map((origin) => (
          <InstanceRow
            key={origin}
            origin={origin}
            isCurrent={origin === currentOrigin}
            phase={
              checking === origin
                ? "checking"
                : badRow === origin
                  ? "bad"
                  : null
            }
            onConnect={onConnect}
            onRemoveRequest={onRemoveRequest}
          />
        ))}
      </ul>
    </div>
  );
}

/** The add-a-new-instance form. */
function AddForm({
  value,
  busy,
  error,
  onChange,
  onSubmit,
}: {
  value: string;
  busy: boolean;
  error: AddError | null;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  const { t } = useTranslation();

  return (
    <div>
      <form onSubmit={onSubmit} className="mt-3 flex gap-2">
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={t("picker.placeholder")}
          aria-label={t("picker.addLabel")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={busy}
          className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-left outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-full bg-primary px-5 py-2 font-medium text-neutral-950 transition hover:bg-primary-strong disabled:opacity-50"
        >
          {busy ? t("picker.connecting") : t("picker.add")}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {t(
            error === "invalid"
              ? "picker.errorInvalid"
              : error === "unreachable"
                ? "picker.errorUnreachable"
                : "picker.errorNotAmphi",
          )}
        </p>
      )}
    </div>
  );
}

/**
 * The Minecraft-style server list: every instance this shell has been
 * pointed at — Connect one, remove one (behind a confirm), or add a
 * new one. The first-run picker and Settings both embed it — there is
 * exactly one way to choose an instance in this app.
 *
 * Connecting always means connectInstance(): probe, then on health
 * commit (remember + select + reload — every module-level decision
 * reads the instance at load time, the documented 5b switch story).
 * The add form accepts full links too: normalizeInstanceUrl strips
 * them to the origin, so a pasted room URL just works.
 */
export function InstanceChooser() {
  const { t } = useTranslation();
  const [instances, setInstances] = useState(() => listInstances());
  const [checking, setChecking] = useState<string | null>(null);
  const [badRow, setBadRow] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [addError, setAddError] = useState<AddError | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [insecure, setInsecure] = useState<string | null>(null);

  async function connectSaved(origin: string): Promise<void> {
    setBadRow(null);
    setChecking(origin);

    const verdict = await connectInstance(origin);

    setChecking(null);

    // Stay on the list with the row marked on failure — the server
    // may simply be rebooting; nothing is lost by not committing.
    if (verdict !== "ok") setBadRow(origin);
  }

  /** The probe → commit half of "add", shared by both gates. */
  async function commitAdd(origin: string): Promise<void> {
    setBusy(true);
    setAddError(null);

    const verdict = await connectInstance(origin);

    setBusy(false);

    if (verdict !== "ok") setAddError(VERDICT_TO_ADD_ERROR[verdict]);
  }

  function onAdd(event: FormEvent) {
    event.preventDefault();

    const origin = normalizeInstanceUrl(value.trim());

    if (origin === null) {
      setAddError("invalid");
      return;
    }

    // Audit L2: off-loopback http carries the token in cleartext —
    // ask once, here, where the choice is made. Saved rows never
    // nag: this dialog IS the knowing choice the model asks for.
    if (isInsecureInstanceOrigin(origin)) {
      setInsecure(origin);
      return;
    }

    void commitAdd(origin);
  }

  function confirmRemove(): void {
    const origin = removing;

    setRemoving(null);
    if (origin === null) return;

    forgetInstance(origin);
    setInstances(listInstances());

    // Removing the instance you're ON is switching away — same path
    // as Change instance: drop the choice, reload into the picker.
    if (origin === currentInstanceOrigin()) {
      clearInstance();
      window.location.reload();
    }
  }

  return (
    <div className="w-full">
      {instances.length > 0 && (
        <SavedList
          instances={instances}
          currentOrigin={currentInstanceOrigin()}
          checking={checking}
          badRow={badRow}
          onConnect={(origin) => void connectSaved(origin)}
          onRemoveRequest={setRemoving}
        />
      )}

      <AddForm
        value={value}
        busy={busy}
        error={addError}
        onChange={setValue}
        onSubmit={onAdd}
      />

      {removing !== null && (
        <ConfirmDialog
          title={t("picker.removeTitle")}
          body={t("picker.removeBody", { origin: removing })}
          confirmLabel={t("picker.removeConfirm")}
          cancelLabel={t("picker.removeCancel")}
          isDanger
          onConfirm={confirmRemove}
          onCancel={() => setRemoving(null)}
        />
      )}

      {insecure !== null && (
        <ConfirmDialog
          title={t("picker.insecureTitle")}
          body={t("picker.insecureBody", { origin: insecure })}
          confirmLabel={t("picker.insecureConfirm")}
          cancelLabel={t("picker.insecureCancel")}
          onConfirm={() => {
            const origin = insecure;

            setInsecure(null);
            void commitAdd(origin);
          }}
          onCancel={() => setInsecure(null)}
        />
      )}
    </div>
  );
}
