import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { createRoom, RoomCapacityError } from "../api";
import { useSessionUser } from "../auth";
import { isDesktopClient } from "../desktop";
import { connectInstance, currentInstanceOrigin } from "../instance";
import { parseJoinInput } from "../joinInput";
import { ChangeInstanceButton } from "./ChangeInstanceButton";

/** What the join row's last submit produced, under the input. */
type JoinNotice =
  | { kind: "foreign"; origin: string }
  | { kind: "invalid" }
  | { kind: "probeFailed"; origin: string };

/**
 * The lobby (D2 shape). One paste box for everyone — a room id or a
 * full link from a friend — plus, per the closed-registration story:
 * accounts get the Create room button, visitors get the quiet
 * log-in hint. The join row's brain is the pure parseJoinInput.
 */
export function Landing() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isPending, user } = useSessionUser();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"full" | "unreachable" | null>(null);

  const [joinText, setJoinText] = useState("");
  const [joinNotice, setJoinNotice] = useState<JoinNotice | null>(null);
  const [addingInstance, setAddingInstance] = useState(false);

  const joinBlank = joinText.trim() === "";

  async function onNewRoom() {
    setBusy(true);
    setError(null);

    try {
      const room = await createRoom();
      navigate(`/r/${room.id}`);
    } catch (err) {
      setError(err instanceof RoomCapacityError ? "full" : "unreachable");
      setBusy(false);
    }
  }

  function onJoin(event: FormEvent) {
    event.preventDefault();
    if (joinBlank) return; // the button is disabled, Enter must idle too

    // Browsers are their own instance; the desktop shell targets its
    // chosen one — either way that's what "same-origin" means here.
    const ownOrigin = currentInstanceOrigin() || window.location.origin;
    const parsed = parseJoinInput(joinText, ownOrigin);

    if (parsed.kind === "room") navigate(`/r/${parsed.roomId}`);
    else setJoinNotice(parsed);
  }

  async function onAddForeignInstance(origin: string) {
    setAddingInstance(true);

    const verdict = await connectInstance(origin);

    // "ok" reloads into the new instance and never comes back here.
    setAddingInstance(false);
    if (verdict !== "ok") setJoinNotice({ kind: "probeFailed", origin });
  }

  return (
    <main className="my-auto w-full max-w-md text-center">
      <h1 className="text-4xl font-semibold tracking-tight">
        {t("landing.title")}
      </h1>
      <h2 className="mt-3 text-lg text-neutral-400">{t("landing.tagline")}</h2>

      <form onSubmit={onJoin} className="mt-10 flex gap-2">
        <input
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          aria-label={t("landing.joinLabel")}
          placeholder={t("landing.joinPlaceholder")}
          value={joinText}
          onChange={(e) => {
            setJoinText(e.target.value);
            setJoinNotice(null); // a fresh edit resets the verdict
          }}
          className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-left outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={joinBlank}
          className="shrink-0 rounded-full bg-primary px-5 py-2 font-medium text-neutral-950 transition hover:bg-primary-strong disabled:opacity-50"
        >
          {t("landing.join")}
        </button>
      </form>

      {joinNotice?.kind === "foreign" && (
        <p role="status" className="mt-3 text-sm text-neutral-400">
          {t("landing.joinForeign")}{" "}
          {/* Only the desktop can act on another instance — a browser
              IS its instance. Feeds the picker's probe → commit path. */}
          {isDesktopClient() && (
            <button
              type="button"
              onClick={() => void onAddForeignInstance(joinNotice.origin)}
              disabled={addingInstance}
              className="text-primary-strong underline transition hover:text-primary disabled:opacity-50"
            >
              {t("landing.joinForeignAdd")}
            </button>
          )}
        </p>
      )}
      {joinNotice?.kind === "invalid" && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {t("landing.joinInvalid")}
        </p>
      )}
      {joinNotice?.kind === "probeFailed" && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {t("landing.joinForeignFailed", { origin: joinNotice.origin })}
        </p>
      )}

      {isPending ? (
        <p className="mt-8 text-neutral-500">{t("landing.loading")}</p>
      ) : user ? (
        <button
          type="button"
          onClick={onNewRoom}
          disabled={busy}
          className="mt-8 rounded-full bg-primary px-6 py-2.5 font-medium text-neutral-950 transition hover:bg-primary-strong disabled:opacity-50"
        >
          {busy ? t("landing.creating") : t("landing.create")}
        </button>
      ) : (
        <p className="mt-8 text-sm text-neutral-400">
          <Link to="/login" className="text-primary-strong underline">
            {t("landing.joinHint")}
          </Link>
        </p>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-400">
          {t(
            error === "full" ? "landing.errorFull" : "landing.errorUnreachable",
          )}{" "}
          {/* The unreachable case may be a wrong/dead instance choice —
              only the desktop can do anything about that. */}
          {error === "unreachable" && isDesktopClient() && (
            <ChangeInstanceButton />
          )}
        </p>
      )}
    </main>
  );
}
