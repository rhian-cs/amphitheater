import type { RoomView } from "@amphi/shared/rooms";

/** The server forgot this room: bad id, expired, or never existed. */
export class RoomNotFoundError extends Error {
  constructor() {
    super("room not found");
    this.name = "RoomNotFoundError";
  }
}

/** The server hit its room cap (503). */
export class RoomCapacityError extends Error {
  constructor() {
    super("room capacity reached");
    this.name = "RoomCapacityError";
  }
}

/** Mint a room on the server. */
export async function createRoom(): Promise<RoomView> {
  const res = await fetch("/api/rooms", { method: "POST" });

  if (res.status === 503) throw new RoomCapacityError();
  if (!res.ok) throw new Error(`unexpected status ${res.status}`);

  return res.json();
}

/** Fetch the slim view of a room. */
export async function getRoom(id: string): Promise<RoomView> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(id)}`);

  if (res.status === 404) throw new RoomNotFoundError();
  if (!res.ok) throw new Error(`unexpected status ${res.status}`);

  return res.json();
}
