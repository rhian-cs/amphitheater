// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DISPLAY_NAME_CHANGED_EVENT,
  ensureDisplayName,
} from "../displayName";
import { Navbar } from "./Navbar";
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

function renderNavbar(): ReturnType<typeof render> {
  return render(
    <MemoryRouter>
      <Navbar />
    </MemoryRouter>,
  );
}

/** jsdom serves the page at localhost — the browser case for the brand. */
describe("Navbar brand link", () => {
  it("shows the instance host (no port) and links home", () => {
    renderNavbar();

    const brand = screen.getByRole("link", { name: "localhost" });

    expect(brand.getAttribute("href")).toBe("/");
    expect(brand.textContent).toBe("localhost");
  });
});

describe("Navbar session states", () => {
  afterEach(() => {
    sessionState.isPending = false;
    sessionState.user = null;
  });

  it("pending: no auth action yet, no identity, settings still there", () => {
    sessionState.isPending = true;
    sessionState.user = null;

    renderNavbar();

    expect(screen.queryByRole("link", { name: "Log in" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Log out" })).toBeNull();
    expect(screen.getByRole("link", { name: "Settings" })).toBeTruthy();
  });

  it("account users: name, no pencil, no admin link; log out signs out", () => {
    sessionState.isPending = false;
    sessionState.user = { username: "root", name: "Root", role: "user" };

    renderNavbar();

    expect(screen.getByText("Root")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Rename yourself" }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "Admin" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));

    expect(signOutMock).toHaveBeenCalledOnce();
  });

  it("admins get the admin link", () => {
    sessionState.isPending = false;
    sessionState.user = { username: "root", name: "Root", role: "admin" };

    renderNavbar();

    expect(
      screen.getByRole("link", { name: "Admin" }).getAttribute("href"),
    ).toBe("/admin");
  });
});

describe("Navbar visitor identity", () => {
  afterEach(() => {
    localStorage.clear();
  });

  function becomeVisitor(): void {
    // v0 raw string — the storage layer's migration validates it.
    localStorage.setItem("amphi.displayName", "amber-otter");
    sessionState.isPending = false;
    sessionState.user = null;
  }

  it("shows the stored name tagged (visitor), plus log in", () => {
    becomeVisitor();

    renderNavbar();

    expect(screen.getByText("amber-otter")).toBeTruthy();
    expect(screen.getByText("(visitor)")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Log in" })).toBeTruthy();
  });

  it("renames in place: Enter stores and announces", () => {
    becomeVisitor();

    const heard: string[] = [];
    const listener = (event: Event): void => {
      heard.push((event as CustomEvent<string>).detail);
    };

    window.addEventListener(DISPLAY_NAME_CHANGED_EVENT, listener);

    renderNavbar();

    fireEvent.click(screen.getByRole("button", { name: "Rename yourself" }));

    const input = screen.getByLabelText("Display name");

    expect((input as HTMLInputElement).value).toBe("amber-otter");

    fireEvent.change(input, { target: { value: "bold-lynx" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(ensureDisplayName()).toBe("bold-lynx");
    expect(heard).toEqual(["bold-lynx"]);
    expect(screen.getByText("bold-lynx")).toBeTruthy();

    window.removeEventListener(DISPLAY_NAME_CHANGED_EVENT, listener);
  });

  it("Escape cancels without touching the stored name", () => {
    becomeVisitor();

    renderNavbar();

    fireEvent.click(screen.getByRole("button", { name: "Rename yourself" }));

    const input = screen.getByLabelText("Display name");

    fireEvent.change(input, { target: { value: "never-saved" } });
    fireEvent.keyDown(input, { key: "Escape" });

    expect(ensureDisplayName()).toBe("amber-otter");
    expect(screen.getByText("amber-otter")).toBeTruthy();
    expect(
      screen.queryByLabelText("Display name"),
    ).toBeNull();
  });
});
