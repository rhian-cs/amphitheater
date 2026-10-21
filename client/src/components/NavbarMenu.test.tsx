// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NavbarMenu } from "./NavbarMenu";
import "../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const sessionState = {
  isPending: false,
  user: null as { username: string; name: string; role: string } | null,
};

const signOutMock = vi.fn();

vi.mock("../auth", () => ({
  useSessionUser: () => sessionState,
  signOut: (...args: unknown[]) => signOutMock(...args),
}));

function renderNavbarMenu(): ReturnType<typeof render> {
  return render(
    <MemoryRouter>
      <NavbarMenu />
    </MemoryRouter>,
  );
}

/** jsdom applies no Tailwind, so the desktop row is always in the
 DOM; the panel only exists while open — scope its queries to the
 dialog to ignore the desktop twins. */
function openPanel(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));

  return screen.getByRole("dialog", { name: "Menu" });
}

describe("NavbarMenu mobile panel", () => {
  afterEach(() => {
    sessionState.isPending = false;
    sessionState.user = null;
    localStorage.clear();
    signOutMock.mockClear();
  });

  it("is closed until the hamburger is clicked", () => {
    renderNavbarMenu();

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("visitors: identity chip, settings and log in rows; no admin row", () => {
    renderNavbarMenu();

    const panel = openPanel();

    expect(within(panel).getByText("(visitor)")).toBeTruthy();
    expect(
      within(panel)
        .getByRole("link", { name: "Settings" })
        .getAttribute("href"),
    ).toBe("/settings");
    expect(
      within(panel).getByRole("link", { name: "Log in" }).getAttribute("href"),
    ).toBe("/login");
    expect(within(panel).queryByRole("link", { name: "Admin" })).toBeNull();
  });

  it("admins get the admin row", () => {
    sessionState.user = { username: "root", name: "Root", role: "admin" };

    renderNavbarMenu();

    const panel = openPanel();

    expect(
      within(panel).getByRole("link", { name: "Admin" }).getAttribute("href"),
    ).toBe("/admin");
  });

  it("signed-in account: name shown, log out signs out and closes", () => {
    sessionState.user = { username: "root", name: "Root", role: "user" };

    renderNavbarMenu();

    const panel = openPanel();

    expect(within(panel).getByText("Root")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Log out" }));

    expect(signOutMock).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes after navigating from a row", () => {
    renderNavbarMenu();

    const panel = openPanel();

    fireEvent.click(within(panel).getByRole("link", { name: "Settings" }));

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Escape closes the panel", () => {
    renderNavbarMenu();

    openPanel();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a pointerdown outside closes the panel", () => {
    renderNavbarMenu();

    openPanel();

    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("NavbarMenu inline row (sm and up)", () => {
  afterEach(() => {
    sessionState.user = null;
    localStorage.clear();
  });

  it("shows identity, auth and settings without opening anything", () => {
    renderNavbarMenu();

    expect(screen.getByText("(visitor)")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Log in" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Settings" })).toBeTruthy();
  });

  it("hides the admin link from plain users", () => {
    sessionState.user = { username: "root", name: "Root", role: "user" };

    renderNavbarMenu();

    expect(screen.queryByRole("link", { name: "Admin" })).toBeNull();
  });
});
