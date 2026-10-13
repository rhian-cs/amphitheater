// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesktopBridge as Bridge } from "@amphi/shared/desktop";
import { fakeDesktopBridge } from "../testing/fakeDesktopBridge";
import { stubJsdomDialog } from "../testing/jsdomDialog";
import { SettingsPage } from "./SettingsPage";
import {
  clearInstance,
  currentInstanceOrigin,
  forgetInstance,
  listInstances,
  rememberInstance,
  setInstance,
} from "../instance";
import "../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

// ConfirmDialog needs showModal/close in jsdom.
stubJsdomDialog();

const DESKTOP: Bridge = fakeDesktopBridge();

function stubReload() {
  const reload = vi.fn();
  const original = window.location;

  Object.defineProperty(window, "location", {
    value: { ...original, reload },
    writable: true,
    configurable: true,
  });

  return {
    reload,
    restore: () =>
      Object.defineProperty(window, "location", {
        value: original,
        writable: true,
        configurable: true,
      }),
  };
}

afterEach(() => {
  delete (window as { amphiDesktop?: Bridge }).amphiDesktop;
  clearInstance();
  for (const origin of listInstances()) forgetInstance(origin);
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderSettings() {
  return render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>,
  );
}

function healthy() {
  return vi.fn(
    async () =>
      new Response(
        JSON.stringify({ ok: true, name: "amphitheater", version: "1.0.0" }),
        { status: 200 },
      ),
  );
}

describe("SettingsPage in the browser (D3: slimmed)", () => {
  it("is back, title, and the About link — nothing else", () => {
    renderSettings();

    expect(
      screen.getByRole("link", { name: "Back" }).getAttribute("href"),
    ).toBe("/");
    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "About Amphitheater →" }).getAttribute(
        "href",
      ),
    ).toBe("/about");

    // The instance section is desktop-only; the name editor is gone
    // (the navbar's pencil owns display names since D1).
    expect(screen.queryByText("Instances")).toBeNull();
    expect(screen.queryByLabelText(/Display name/)).toBeNull();
  });
});

describe("SettingsPage back arrow (whence-you-came, home fallback)", () => {
  function renderWithRoutes(initialEntries: string[]) {
    return render(
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route path="/" element={<p>home-stub</p>} />
          <Route path="/r/:id" element={<p>room-stub</p>} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("with app history: goes back to the page the user came from", () => {
    renderWithRoutes(["/r/0011223344556677", "/settings"]);

    fireEvent.click(screen.getByRole("link", { name: "Back" }));

    expect(screen.getByText("room-stub")).toBeTruthy();
  });

  it("deep-linked (first history entry): falls back to home", () => {
    renderWithRoutes(["/settings"]);

    fireEvent.click(screen.getByRole("link", { name: "Back" }));

    expect(screen.getByText("home-stub")).toBeTruthy();
  });
});

describe("SettingsPage in the desktop shell (D3: chooser rows)", () => {
  it("lists saved instances with the current one marked", () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    setInstance("https://current.example");
    rememberInstance("https://current.example");
    rememberInstance("https://other.example");
    renderSettings();

    expect(screen.getByText("Instances")).toBeTruthy();
    expect(screen.getByText("https://current.example")).toBeTruthy();
    expect(screen.getByText("https://other.example")).toBeTruthy();

    // The chosen instance is marked; the other row isn't.
    const currentRow = screen.getByText("https://current.example").closest("li");

    expect(currentRow?.textContent).toContain("current");
    expect(
      screen.getByText("https://other.example").closest("li")?.textContent,
    ).not.toContain("current");
  });

  it("Connect on a saved row probes and commits (reload)", async () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    rememberInstance("https://other.example");
    const fetchMock = healthy();
    vi.stubGlobal("fetch", fetchMock);
    const { reload, restore } = stubReload();
    renderSettings();

    // Rows no longer teleport on click — the button does the work.
    fireEvent.click(screen.getByText("https://other.example"));
    expect(reload).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "https://other.example/api/health",
      expect.anything(),
    );
    expect(currentInstanceOrigin()).toBe("https://other.example");
    restore();
  });

  it("remove asks first; Cancel keeps the instance", async () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    rememberInstance("https://saved.example");
    renderSettings();

    fireEvent.click(
      screen.getByRole("button", { name: "Remove https://saved.example" }),
    );

    // The native <dialog> is open with the naming question.
    expect(
      screen.getByText(/Forget https:\/\/saved\.example\?/),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Forget https://saved.example?")).toBeNull();
    expect(screen.getByText("https://saved.example")).toBeTruthy();
    expect(listInstances()).toEqual(["https://saved.example"]);
  });

  it("confirming Remove forgets the instance", async () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    rememberInstance("https://saved.example");
    rememberInstance("https://stays.example");
    renderSettings();

    fireEvent.click(
      screen.getByRole("button", { name: "Remove https://saved.example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    expect(screen.queryByText("https://saved.example")).toBeNull();
    expect(listInstances()).toEqual(["https://stays.example"]);
  });

  it("removing the instance you're ON clears the choice and reloads", async () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    setInstance("https://current.example");
    rememberInstance("https://current.example");
    const { reload, restore } = stubReload();
    renderSettings();

    fireEvent.click(
      screen.getByRole("button", { name: "Remove https://current.example" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(currentInstanceOrigin()).toBe("");
    restore();
  });

  it("the add form accepts full links, normalized to the origin", async () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    const fetchMock = healthy();
    vi.stubGlobal("fetch", fetchMock);
    const { reload, restore } = stubReload();
    renderSettings();

    // A pasted room URL — the exact string Copy produces.
    fireEvent.change(screen.getByLabelText("Add an instance"), {
      target: { value: "https://amphi.example:5555/r/10e6a10755beb5a3" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));

    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(fetchMock).toHaveBeenCalledWith(
      "https://amphi.example:5555/api/health",
      expect.anything(),
    );
    restore();
  });
});
