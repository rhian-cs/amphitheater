// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminPage } from "./AdminPage";
import type { AdminRoomView, AdminUserView } from "@amphi/shared/admin";import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const sessionState = {
  isPending: false,
  user: null as { username: string; name: string; role: string } | null,
};

vi.mock("../../auth", () => ({
  useSessionUser: () => sessionState,
}));

const apiMocks = vi.hoisted(() => ({
  listAdminRooms: vi.fn(),
  listAdminUsers: vi.fn(),
  createAdminAccount: vi.fn(),
  setAdminAccountRole: vi.fn(),
  deleteAdminAccount: vi.fn(),
}));

vi.mock("../../api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api")>()),
  ...apiMocks,
}));

const ROOMS: AdminRoomView[] = [
  {
    id: "0123456789abcdef",
    createdAt: 1_700_000_000_000,
    expiresAt: 1_700_003_600_000,
    peerCount: 2,
  },
];

const USERS: AdminUserView[] = [
  { id: "u1", username: "root", role: "admin", createdAt: 1_700_000_000_000, isBanned: false },
  { id: "u2", username: "watcher", role: "user", createdAt: 1_700_000_500_000, isBanned: false },
];

beforeEach(() => {
  apiMocks.listAdminRooms.mockResolvedValue(ROOMS);
  apiMocks.listAdminUsers.mockResolvedValue(USERS);
});

function renderAdmin() {
  return render(
    <MemoryRouter>
      <AdminPage />
    </MemoryRouter>,
  );
}

describe("AdminPage (3e)", () => {
  it("turns non-admins away with the honest copy", async () => {
    sessionState.user = { username: "watcher", name: "Watcher", role: "user" };

    renderAdmin();

    expect(
      await screen.findByText("This page is for the server's administrator."),
    ).toBeTruthy();
    expect(apiMocks.listAdminRooms).not.toHaveBeenCalled();
  });

  it("shows rooms and accounts once the admin lands", async () => {
    sessionState.user = { username: "root", name: "Root", role: "admin" };

    renderAdmin();

    expect(await screen.findByText("0123456789abcdef")).toBeTruthy();
    expect(screen.getByText("root")).toBeTruthy();
    expect(screen.getByText("watcher")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy(); // live peer count
  });

  it("creating an account reveals the one-time hand-off once", async () => {
    sessionState.user = { username: "root", name: "Root", role: "admin" };
    apiMocks.createAdminAccount.mockResolvedValueOnce({
      username: "newcomer",
      oneTimePassword: "abc123XYZ_-9",
    });

    renderAdmin();

    fireEvent.change(await screen.findByLabelText("Username"), {
      target: { value: "newcomer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("abc123XYZ_-9")).toBeTruthy();
    expect(apiMocks.createAdminAccount).toHaveBeenCalledWith("newcomer");
  });

  it("last-admin guard failures surface as copy, not crashes", async () => {
    sessionState.user = { username: "root", name: "Root", role: "admin" };
    const { LastAdminError } = await import("../../api");
    apiMocks.deleteAdminAccount.mockRejectedValueOnce(
      new LastAdminError(),
    );

    renderAdmin();

    const deleteButtons = await screen.findAllByRole("button", { name: "Delete" });

    fireEvent.click(deleteButtons[0]);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "The last administrator can't be demoted or deleted.",
    );
  });
});
