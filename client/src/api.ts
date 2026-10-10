import type {
  AdminNetworkHistory,
  AdminRoomView,
  AdminUserView,
  AdminVitals,
  CreateAccountResponse,
} from "@amphi/shared/admin";
import type { RoomView } from "@amphi/shared/rooms";
import { apiFetch } from "./instance";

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

/** No session: room creation needs an account (401, task 3d). */
export class AuthRequiredError extends Error {
  constructor() {
    super("sign in to create rooms");
    this.name = "AuthRequiredError";
  }
}

/** Mint a room on the server. */
export async function createRoom(): Promise<RoomView> {
  const res = await apiFetch("/api/rooms", { method: "POST" });

  if (res.status === 503) throw new RoomCapacityError();
  if (res.status === 401) throw new AuthRequiredError();
  if (!res.ok) throw new Error(`unexpected status ${res.status}`);

  return res.json();
}

/** Fetch the slim view of a room. */
export async function getRoom(id: string): Promise<RoomView> {
  const res = await apiFetch(`/api/rooms/${encodeURIComponent(id)}`);

  if (res.status === 404) throw new RoomNotFoundError();
  if (!res.ok) throw new Error(`unexpected status ${res.status}`);

  return res.json();
}

/* ---- admin pane (3e) --------------------------------------------- */

export class AdminForbiddenError extends Error {
  constructor() {
    super("admins only");
    this.name = "AdminForbiddenError";
  }
}

export class UsernameTakenError extends Error {
  constructor() {
    super("username unavailable");
    this.name = "UsernameTakenError";
  }
}

export class LastAdminError extends Error {
  constructor() {
    super("last admin");
    this.name = "LastAdminError";
  }
}

async function adminJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);

  if (res.status === 403) throw new AdminForbiddenError();
  if (res.status === 409) throw new UsernameTakenError();
  if (!res.ok) throw new Error(`unexpected status ${res.status}`);

  return res.json();
}

export async function listAdminRooms(): Promise<AdminRoomView[]> {
  const { rooms } = await adminJson<{ rooms: AdminRoomView[] }>(
    "/api/admin/rooms",
  );

  return rooms;
}

export async function listAdminUsers(): Promise<AdminUserView[]> {
  const { users } = await adminJson<{ users: AdminUserView[] }>(
    "/api/admin/users",
  );

  return users;
}

export async function listAdminVitals(): Promise<AdminVitals> {
  return adminJson<AdminVitals>("/api/admin/vitals");
}

export async function createAdminAccount(
  username: string,
): Promise<CreateAccountResponse> {
  return adminJson<CreateAccountResponse>("/api/admin/users", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username }),
  });
}

export async function setAdminAccountRole(
  id: string,
  role: "admin" | "user",
): Promise<void> {
  const res = await apiFetch(
    `/api/admin/users/${encodeURIComponent(id)}/role`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role }),
    },
  );

  if (res.status === 403) throw new AdminForbiddenError();
  if (res.status === 409) throw new LastAdminError();
  if (!res.ok) throw new Error(`unexpected status ${res.status}`);
}

export async function deleteAdminAccount(id: string): Promise<void> {
  const res = await apiFetch(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });

  if (res.status === 403) throw new AdminForbiddenError();
  if (res.status === 409) throw new LastAdminError();
  if (!res.ok) throw new Error(`unexpected status ${res.status}`);
}

export type AdminNetworkWindow = "1h" | "24h" | "7d" | "all";

/** Room-attributed network history for the admin pane (phase 2). */
export async function listAdminNetwork(
  window: AdminNetworkWindow,
): Promise<AdminNetworkHistory> {
  return adminJson<AdminNetworkHistory>(`/api/admin/network?window=${window}`);
}
