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

  it("stops a foreign link with the notice — browsers get no add-instance action", () => {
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
    expect(
      screen.getByRole("status").textContent,
    ).not.toContain("Add instance");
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

describe("Landing join row on the desktop shell (D2)", () => {
  beforeEach(() => {
    sessionState.isPending = false;
    sessionState.user = null;
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
  });

  afterEach(() => {
    delete (window as { amphiDesktop?: Bridge }).amphiDesktop;
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("Add instance on the foreign notice commits the probe → connect path", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ ok: true, name: "amphitheater", version: "1.0.0" }),
          { status: 200 },
        ),
      ),
    );
    const restore = stubReload();
    renderLanding();

    fireEvent.change(screen.getByLabelText("Room link or id"), {
      target: { value: "https://elsewhere.example/r/0123456789abcdef" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add instance" }));

    // Connected: the choice AND the memory both carry the origin, and
    // the commit reloaded into it.
    await waitFor(() => {
      expect(
        (window.location as unknown as { reload: ReturnType<typeof vi.fn> })
          .reload,
      ).toHaveBeenCalled();
    });
    expect(localStorage.getItem("amphi.instance")).toContain(
      "https://elsewhere.example",
    );
    expect(localStorage.getItem("amphi.instances")).toContain(
      "https://elsewhere.example",
    );
    restore();
  });

  it("a failed probe reports the origin and does not commit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("refused");
      }),
    );
    const restore = stubReload();
    renderLanding();

    fireEvent.change(screen.getByLabelText("Room link or id"), {
      target: { value: "https://gone.example/r/0123456789abcdef" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add instance" }));

    const alert = await screen.findByRole("alert");

    expect(alert.textContent).toContain("https://gone.example");
    expect(localStorage.getItem("amphi.instance")).toBeNull();
    restore();
  });
});
