// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { SettingsPage } from "./SettingsPage";
import "../i18n"; // initializes i18next for useTranslation

// vitest runs without globals, so RTL's auto-cleanup never registers.
afterEach(cleanup);

function renderSettings() {
  return render(
    <MemoryRouter>
      <SettingsPage />
    </MemoryRouter>,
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
      screen
        .getByRole("link", { name: "About Amphitheater →" })
        .getAttribute("href"),
    ).toBe("/about");

    // The name editor is gone (the navbar's pencil owns display
    // names since D1); the instance section died with the shell.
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
