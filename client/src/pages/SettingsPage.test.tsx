// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesktopBridge as Bridge } from "@amphi/shared/desktop";
import { fakeDesktopBridge } from "../testing/fakeDesktopBridge";
import { SettingsPage } from "./SettingsPage";
import { ensureDisplayName } from "../displayName";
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

describe("SettingsPage in the browser", () => {
  it("explains the server is chosen for you, no change button", () => {
    renderSettings();

    expect(screen.getByText(/web client, served by/)).toBeTruthy();
    expect(screen.queryByText("Change instance")).toBeNull();
  });

  it("edits and persists the display name", () => {
    renderSettings();

    fireEvent.change(screen.getByLabelText(/Display name/), {
      target: { value: "neat-osprey" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Saved.")).toBeTruthy();
    expect(ensureDisplayName()).toBe("neat-osprey");
  });

  it("refuses invalid names without touching storage", () => {
    renderSettings();

    fireEvent.change(screen.getByLabelText(/Display name/), {
      target: { value: "  padded  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("alert").textContent).toMatch(/1–32 characters/);
    expect(ensureDisplayName()).not.toBe("  padded  ");
  });
});

describe("SettingsPage in the desktop shell", () => {
  it("shows the chosen instance and switches via the saved list", async () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    setInstance("https://current.example");
    rememberInstance("https://current.example");
    rememberInstance("https://other.example");
    const { reload } = stubReload();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ ok: true, name: "amphitheater" }), {
            status: 200,
          }),
      ),
    );
    renderSettings();

    expect(
      screen.getByText(/Connected to https:\/\/current\.example/),
    ).toBeTruthy();

    // The chooser lives here too — pick another saved instance.
    fireEvent.click(await screen.findByText("https://other.example"));

    // The click runs an async probe before committing.
    await waitFor(() =>
      expect(currentInstanceOrigin()).toBe("https://other.example"),
    );
    expect(reload).toHaveBeenCalled();
  });

  it("namespaces the saved name to the instance", () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = DESKTOP;
    setInstance("https://amphi.example");
    renderSettings();

    fireEvent.change(screen.getByLabelText(/Display name/), {
      target: { value: "eager-otter" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(
      localStorage.getItem("amphi.displayName.https://amphi.example"),
    ).toBe(JSON.stringify({ v: 1, value: "eager-otter" }));
  });
});
