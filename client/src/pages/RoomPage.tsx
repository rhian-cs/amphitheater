import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { isRoomId } from "@amphi/shared";
import type { RoomView } from "@amphi/shared";
import { getRoom, RoomNotFoundError } from "../api";

type State =
  | { phase: "loading" }
  | { phase: "ready"; room: RoomView }
  | { phase: "missing" }
  | { phase: "error"; message: string };

/** The shared action-button look (one style token, used by several states). */
const PILL =
  "mt-6 inline-block rounded-full bg-amber-400 px-6 py-2.5 font-medium text-neutral-950 transition hover:bg-amber-300";

/** RoomPage: owns the fetch state machine; renders one component per phase. */
export function RoomPage() {
  const { id = "" } = useParams();
  const [state, setState] = useState<State>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);

  const isBadId = !isRoomId(id);

  useEffect(() => {
    if (isBadId) return;

    let cancelled = false;

    getRoom(id)
      .then((room) => {
        if (!cancelled) setState({ phase: "ready", room });
      })
      .catch((err: unknown) => {
        if (cancelled) return;

        setState(
          err instanceof RoomNotFoundError
            ? { phase: "missing" }
            : { phase: "error", message: "Could not reach the server." },
        );
      });

    return () => {
      cancelled = true;
    };
  }, [id, isBadId, attempt]);

  if (isBadId) return <BadLinkPanel />;

  switch (state.phase) {
    case "loading":
      return <LoadingRoom />;
    case "missing":
      return <MissingRoom />;
    case "error":
      return (
        <FailedRoom
          message={state.message}
          onRetry={() => {
            setState({ phase: "loading" });
            setAttempt((n) => n + 1);
          }}
        />
      );
    case "ready":
      return <WaitingRoom room={state.room} />;
  }
}

function LoadingRoom() {
  return (
    <main className="text-center">
      <p className="animate-pulse text-neutral-400">Checking the room…</p>
    </main>
  );
}

function MissingRoom() {
  return (
    <main className="w-full max-w-md text-center">
      <h1 className="text-xl font-semibold">This room is gone</h1>
      <p className="mt-2 text-neutral-400">
        It never existed, or it sat empty long enough to be cleaned up.
      </p>
      <Link to="/" className={PILL}>
        Create your own
      </Link>
    </main>
  );
}

function FailedRoom({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <main className="w-full max-w-md text-center">
      <p role="alert" className="text-red-400">
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-full border border-neutral-700 px-5 py-2 text-sm transition hover:border-neutral-500"
      >
        Try again
      </button>
    </main>
  );
}

function WaitingRoom({ room }: { room: RoomView }) {
  return (
    <main className="w-full max-w-3xl text-center">
      <p className="font-mono text-sm text-neutral-500">{room.id}</p>
      <h1 className="mt-2 flex items-center justify-center gap-3 text-xl font-semibold">
        <span className="size-2.5 animate-pulse rounded-full bg-amber-400" />
        Nobody is sharing yet
      </h1>
      <p className="mt-3 text-neutral-400">
        When a screen share starts, it shows up here — and anybody in the room
        can start one.
      </p>
    </main>
  );
}

function BadLinkPanel() {
  return (
    <main className="w-full max-w-md text-center">
      <h1 className="text-xl font-semibold">This link looks off</h1>
      <p className="mt-2 text-neutral-400">
        A room id is 16 characters of letters and numbers — double-check the
        link you were sent.
      </p>
      <Link to="/" className={PILL}>
        Back to the lobby
      </Link>
    </main>
  );
}
