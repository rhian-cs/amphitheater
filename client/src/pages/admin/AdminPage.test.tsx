// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubJsdomDialog } from "../../testing/jsdomDialog";
import { AdminPage } from "./AdminPage";
import type {
  AdminNetworkHistory,
  AdminRoomView,
  AdminUserView,
  AdminVitals,
} from "@amphi/shared/admin";
import "../../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

// jsdom implements neither showModal nor close on <dialog> — the
// shared stub covers the two methods ConfirmDialog touches.
stubJsdomDialog();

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
  listAdminVitals: vi.fn(),
  listAdminNetwork: vi.fn(),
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

const VITALS: AdminVitals = {
  now: 1_700_000_000_000,
  startedAt: 1_700_000_000_000 - 11_520_000,
  uptimeMs: 11_520_000,
  process: { rssBytes: 150_000_000, maxRssBytes: 160_000_000, cpuPercent: 12.3 },
  worker: null,
  memory: { totalBytes: 16 * 1024 ** 3, freeBytes: 8 * 1024 ** 3 },
};
const NETWORK: AdminNetworkHistory = {
  window: "24h",
  fromMs: 1_700_000_000_000 - 86_400_000,
  toMs: 1_700_000_000_000,
  bucketMs: 180_000,
  points: [{ t: 1_700_000_000_000, inBytes: 0, outBytes: 0, peers: 0 }],
  rooms: [],
};


beforeEach(() => {
  apiMocks.listAdminRooms.mockResolvedValue(ROOMS);
  apiMocks.listAdminUsers.mockResolvedValue(USERS);
  apiMocks.listAdminVitals.mockResolvedValue(VITALS);
  apiMocks.listAdminNetwork.mockResolvedValue(NETWORK);
});

function renderAdmin() {
  return render(
    <MemoryRouter>
      <AdminPage />
    </MemoryRouter>,
  );
}

/** Radix opens its dropdown on pointerdown; fire both like a real click. */
function openRowMenu(kebab: HTMLElement): void {
  fireEvent.pointerDown(kebab);
  fireEvent.click(kebab);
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
    expect(screen.getByText("Up 3h 12m")).toBeTruthy(); // vitals card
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

    const kebab = await screen.findByRole("button", {
      name: "Account actions for root",
    });
    openRowMenu(kebab);
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Delete" }),
    );
    const dialog = screen.getByRole("dialog");

    expect(dialog.textContent).toContain("Delete root?");

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Delete account" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "The last administrator can't be demoted or deleted.",
    );
  });
});

describe("account row menu + confirmation", () => {
  it("keeps write buttons out of sight until the kebab opens", async () => {
    sessionState.user = { username: "root", name: "Root", role: "admin" };

    renderAdmin();

    await screen.findByText("watcher");
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Make administrator" }),
    ).toBeNull();
  });

  it("promotes only after the dialog names the account and is confirmed", async () => {
    sessionState.user = { username: "root", name: "Root", role: "admin" };
    apiMocks.setAdminAccountRole.mockResolvedValueOnce(undefined);

    renderAdmin();

    openRowMenu(
      await screen.findByRole("button", {
        name: "Account actions for watcher",
      }),
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Make administrator" }),
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Make watcher an administrator?");

    fireEvent.click(
      within(dialog).getByRole("button", { name: "Make administrator" }),
    );

    await waitFor(() =>
      expect(apiMocks.setAdminAccountRole).toHaveBeenCalledWith("u2", "admin"),
    );
  });

  it("a cancelled delete fires nothing", async () => {
    sessionState.user = { username: "root", name: "Root", role: "admin" };

    renderAdmin();

    openRowMenu(
      await screen.findByRole("button", {
        name: "Account actions for watcher",
      }),
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Delete" }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(apiMocks.deleteAdminAccount).not.toHaveBeenCalled();
  });

  it("repaints right after a confirmed delete — not at the next poll tick", async () => {
    sessionState.user = { username: "root", name: "Root", role: "admin" };
    apiMocks.deleteAdminAccount.mockResolvedValueOnce(undefined);

    renderAdmin();

    await screen.findByText("watcher");
    const callsBefore = apiMocks.listAdminUsers.mock.calls.length;

    openRowMenu(
      screen.getByRole("button", { name: "Account actions for watcher" }),
    );
    fireEvent.click(
      await screen.findByRole("menuitem", { name: "Delete" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Delete account" }),
    );

    // No timer advancement here: the refetch must follow the write.
    await waitFor(() =>
      expect(apiMocks.deleteAdminAccount).toHaveBeenCalledWith("u2"),
    );
    await waitFor(() =>
      expect(apiMocks.listAdminUsers.mock.calls.length).toBeGreaterThan(
        callsBefore,
      ),
    );
  });
});

describe("snapshot refresh on writes", () => {
  it("refetches when an account is created", async () => {
    sessionState.user = { username: "root", name: "Root", role: "admin" };
    apiMocks.createAdminAccount.mockResolvedValueOnce({
      username: "newcomer",
      oneTimePassword: "abc123XYZ_-9",
    });

    renderAdmin();

    await screen.findByText("watcher");
    const callsBefore = apiMocks.listAdminUsers.mock.calls.length;

    fireEvent.change(await screen.findByLabelText("Username"), {
      target: { value: "newcomer" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await screen.findByText("abc123XYZ_-9");

    await waitFor(() =>
      expect(apiMocks.listAdminUsers.mock.calls.length).toBeGreaterThan(
        callsBefore,
      ),
    );
  });
});
