import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  clearInstance,
  currentInstanceOrigin,
  forgetInstance,
  listInstances,
  normalizeInstanceUrl,
  probeInstance,
  rememberInstance,
  setInstance,
  type HealthVerdict,
} from "../instance";

/** Why the add form refused, in the order the checks run. */
export type AddError = "invalid" | "unreachable" | "notAmphitheater";

const VERDICT_TO_ADD_ERROR: Record<Exclude<HealthVerdict, "ok">, AddError> = {
  unreachable: "unreachable",
  notAmphitheater: "notAmphitheater",
};

/** One saved instance: click to connect, ✕ to remove. */
function InstanceRow({
  origin,
  phase,
  onConnect,
  onRemove,
}: {
  origin: string;
  phase: "checking" | "bad" | null;
  onConnect: (origin: string) => void;
  onRemove: (origin: string) => void;
}) {
  const { t } = useTranslation();

  return (
    <li className="flex items-center justify-between gap-2 rounded-lg border border-neutral-800 bg-neutral-900/60 px-3 py-2">
      <button
        type="button"
        onClick={() => onConnect(origin)}
        disabled={phase === "checking"}
        className="min-w-0 flex-1 truncate text-left text-sm text-neutral-200 transition hover:text-primary-strong disabled:opacity-50"
      >
        {phase === "checking" ? (
          <span className="animate-pulse text-neutral-500">
            {t("picker.connecting")}
          </span>
        ) : (
          <>
            {origin}
            {phase === "bad" && (
              <span className="ml-2 text-xs text-red-400">
                {t("picker.rowUnreachable")}
              </span>
            )}
          </>
        )}
      </button>

      <button
        type="button"
        aria-label={t("picker.remove", { origin })}
        onClick={() => onRemove(origin)}
        disabled={phase === "checking"}
        className="shrink-0 rounded px-2 py-1 text-neutral-600 transition hover:bg-neutral-800 hover:text-red-400 disabled:opacity-50"
      >
        ✕
      </button>
    </li>
  );
}

/** The saved-instance list — MRU order is the storage layer's job. */
function SavedList({
  instances,
  checking,
  badRow,
  onConnect,
  onRemove,
}: {
  instances: string[];
  checking: string | null;
  badRow: string | null;
  onConnect: (origin: string) => void;
  onRemove: (origin: string) => void;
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
            phase={
              checking === origin
                ? "checking"
                : badRow === origin
                  ? "bad"
                  : null
            }
            onConnect={onConnect}
            onRemove={onRemove}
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
          {busy ? t("picker.connecting") : t("picker.connect")}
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
 * pointed at, click one to connect, plus the add-a-new-one form. The
 * first-run picker and Settings both embed it — there is exactly one
 * way to choose an instance in this app.
 *
 * Connecting always means: probe, then commit (remember + select +
 * reload — every module-level decision reads the instance at load
 * time, the documented 5b switch story).
 */
export function InstanceChooser() {
  const [instances, setInstances] = useState(() => listInstances());
  const [checking, setChecking] = useState<string | null>(null);
  const [badRow, setBadRow] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [addError, setAddError] = useState<AddError | null>(null);

  function commit(origin: string): void {
    rememberInstance(origin);
    setInstance(origin);
    window.location.reload();
  }

  async function connectSaved(origin: string): Promise<void> {
    setBadRow(null);
    setChecking(origin);

    const verdict = await probeInstance(origin);

    setChecking(null);

    // Stay on the list with the row marked on failure — the server
    // may simply be rebooting; nothing is lost by not committing.
    if (verdict === "ok") commit(origin);
    else setBadRow(origin);
  }

  async function onAdd(event: FormEvent) {
    event.preventDefault();

    const origin = normalizeInstanceUrl(value.trim());

    if (origin === null) {
      setAddError("invalid");
      return;
    }

    setBusy(true);
    setAddError(null);

    const verdict = await probeInstance(origin);

    setBusy(false);

    if (verdict === "ok") commit(origin);
    else setAddError(VERDICT_TO_ADD_ERROR[verdict]);
  }

  function onRemove(origin: string): void {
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
          checking={checking}
          badRow={badRow}
          onConnect={(origin) => void connectSaved(origin)}
          onRemove={onRemove}
        />
      )}

      <AddForm
        value={value}
        busy={busy}
        error={addError}
        onChange={setValue}
        onSubmit={onAdd}
      />
    </div>
  );
}
