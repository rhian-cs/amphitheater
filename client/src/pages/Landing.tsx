import { useState } from "react";
import { useNavigate } from "react-router";
import { createRoom, RoomCapacityError } from "../api";

export function Landing() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onNewRoom() {
    setBusy(true);
    setError(null);

    try {
      const room = await createRoom();
      navigate(`/r/${room.id}`);
    } catch (err) {
      setError(
        err instanceof RoomCapacityError
          ? "This server is full — try again in a little while."
          : "Could not reach the server.",
      );
      setBusy(false);
    }
  }

  return (
    <main className="w-full max-w-md text-center">
      <h1 className="text-4xl font-semibold tracking-tight">Amphitheater</h1>
      <p className="mt-3 text-neutral-400">
        Share your screen with a link. No accounts, no installs — anything with
        a browser can watch.
      </p>

      <button
        type="button"
        onClick={onNewRoom}
        disabled={busy}
        className="mt-8 rounded-full bg-amber-400 px-6 py-2.5 font-medium text-neutral-950 transition hover:bg-amber-300 disabled:opacity-50"
      >
        {busy ? "Opening…" : "Create a room"}
      </button>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-400">
          {error}
        </p>
      )}
    </main>
  );
}
