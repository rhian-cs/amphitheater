// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  it("anonymous visitors are join-only: log-in hint, no create button", () => {
    sessionState.isPending = false;
    sessionState.user = null;

    renderLanding();

    expect(
      screen
        .getByRole("link", { name: "Log in to create a room →" })
        .getAttribute("href"),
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

describe("Landing error state", () => {
  it("a failed create shows the unreachable alert", async () => {
    sessionState.isPending = false;
    sessionState.user = { username: "root", name: "Root", role: "admin" };
    createRoomMock.mockRejectedValue(new Error("fetch failed"));
    renderLanding();

    fireEvent.click(
      await screen.findByRole("button", { name: "Create a room" }),
    );

    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});

describe("Landing join row (D2)", () => {
  beforeEach(() => {
    sessionState.isPending = false;
    sessionState.user = null;
  });

  it("joins straight from a bare room id", () => {
    renderLanding();

    fireEvent.change(screen.getByLabelText("Room link or id"), {
      target: { value: "0123456789abcdef" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(screen.getByText("room sentinel")).toBeTruthy();
  });

  it("joins from a same-origin room link", () => {
    // jsdom serves this suite from localhost:3000.
    renderLanding();

    fireEvent.change(screen.getByLabelText("Room link or id"), {
      target: { value: "http://localhost:3000/r/0123456789abcdef" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(screen.getByText("room sentinel")).toBeTruthy();
  });

  it("stops a foreign link with the notice", () => {
    renderLanding();

    fireEvent.change(screen.getByLabelText("Room link or id"), {
      target: { value: "https://elsewhere.example/r/0123456789abcdef" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(
      screen.getByText(
        "That's another instance — rooms live on the server that created them.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("status").textContent).not.toContain(
      "Add instance",
    );
    expect(screen.queryByText("room sentinel")).toBeNull();
  });

  it("rejects garbage with the error line and stays put", () => {
    renderLanding();

    fireEvent.change(screen.getByLabelText("Room link or id"), {
      target: { value: "hello world" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(
      screen.getByText("That doesn't look like a room link or id."),
    ).toBeTruthy();
    expect(screen.queryByText("room sentinel")).toBeNull();
  });

  it("keeps Join disabled until the input has something", () => {
    renderLanding();

    expect(
      (screen.getByRole("button", { name: "Join" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.change(screen.getByLabelText("Room link or id"), {
      target: { value: "  " },
    });

    expect(
      (screen.getByRole("button", { name: "Join" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
