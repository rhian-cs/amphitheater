// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesktopBridge as Bridge } from "@amphi/shared/desktop";
import { fakeDesktopBridge } from "../testing/fakeDesktopBridge";
import { Landing } from "./Landing";
import { setInstance } from "../instance";
import "../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

const DESKTOP: Bridge = fakeDesktopBridge();

/** The change-instance button commits by reloading; jsdom's is unimplemented. */
function stubReload() {
  const reload = vi.fn();
  const original = window.location;

  Object.defineProperty(window, "location", {
    value: { ...original, reload },
    writable: true,
    configurable: true,
  });

  return () =>
    Object.defineProperty(window, "location", {
      value: original,
      writable: true,
      configurable: true,
    });
}

const sessionState = {
  isPending: false,
  user: null as { username: string; name: string; role: string } | null,
};

vi.mock("../auth", () => ({
  useSessionUser: () => sessionState,
  signOut: vi.fn(),
}));

const createRoomMock = vi.fn();

vi.mock("../api", () => ({
  createRoom: (...args: unknown[]) => createRoomMock(...args),
  RoomCapacityError: class RoomCapacityError extends Error {},
}));

function renderLanding() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/r/:id" element={<div>room sentinel</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Landing session flip (3d)", () => {
  it("anonymous visitors are join-only: sign-in copy, no create button", () => {
    sessionState.isPending = false;
    sessionState.user = null;

    renderLanding();

    expect(
      screen.getByText(
        "Creating a room needs an account — ask this server's administrator for one.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
    ).toBe("/login");
    expect(screen.queryByRole("button", { name: "Create a room" })).toBeNull();
  });

  it("signed-in visitors can mint rooms and land in them", async () => {
    sessionState.isPending = false;
    sessionState.user = { username: "root", name: "Root", role: "admin" };
    createRoomMock.mockResolvedValueOnce({ id: "0123456789abcdef" });

    renderLanding();

    fireEvent.click(screen.getByRole("button", { name: "Create a room" }));

    await waitFor(() => {
      expect(screen.getByText("room sentinel")).toBeTruthy();
    });
    expect(createRoomMock).toHaveBeenCalledOnce();
  });

  it("a pending session shows the loading line instead of a flip", () => {
    sessionState.isPending = true;
    sessionState.user = null;

    renderLanding();

    expect(screen.getByText("Checking…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create a room" })).toBeNull();
  });
});

describe("Landing offline state (5b desktop)", () => {
  afterEach(() => {
    delete (window as { amphiDesktop?: Bridge }).amphiDesktop;
    localStorage.clear();
  });

  it("offers change-instance when the desktop can't reach its instance", async () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    setInstance("https://gone.example");
    sessionState.isPending = false;
    sessionState.user = { username: "root", name: "Root", role: "admin" };
    createRoomMock.mockRejectedValue(new Error("fetch failed"));
    const restore = stubReload();
    renderLanding();

    fireEvent.click(
      await screen.findByRole("button", { name: "Create a room" }),
    );
    fireEvent.click(await screen.findByText("Change instance"));

    // The dead choice is gone and the reload heads for the picker.
    expect(localStorage.getItem("amphi.instance")).toBeNull();

    const location = window.location as unknown as {
      reload: ReturnType<typeof vi.fn>;
    };

    expect(location.reload).toHaveBeenCalled();
    restore();
  });

  it("keeps browsers on plain retry copy (no instance to change)", async () => {
    sessionState.isPending = false;
    sessionState.user = { username: "root", name: "Root", role: "admin" };
    createRoomMock.mockRejectedValue(new Error("fetch failed"));
    renderLanding();

    fireEvent.click(
      await screen.findByRole("button", { name: "Create a room" }),
    );

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Change instance")).toBeNull();
  });
});
