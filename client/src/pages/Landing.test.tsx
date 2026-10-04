// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Landing } from "./Landing";
import "../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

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
      screen.getByText("Creating a room needs an account — ask this server's administrator for one."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(
      "/login",
    );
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
