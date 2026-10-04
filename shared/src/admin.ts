/**
 * Admin-pane API shapes (3e). Read-mostly views of server state plus
 * the one write path: admin-created accounts with a one-time password
 * that is shown exactly once at creation.
 */

/** One room in the admin pane: lifecycle + live occupancy. */
export type AdminRoomView = {
  id: string;
  createdAt: number;
  expiresAt: number;
  peerCount: number;
};

/** One account in the admin pane. */
export type AdminUserView = {
  id: string;
  username: string;
  role: string;
  createdAt: number;
  isBanned: boolean;
};

/** Response of POST /api/admin/users — the hand-off to copy now. */
export type CreateAccountResponse = {
  username: string;
  oneTimePassword: string;
};
