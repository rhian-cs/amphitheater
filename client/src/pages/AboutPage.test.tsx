// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubJsdomDialog } from "../testing/jsdomDialog";
import { AboutPage } from "./AboutPage";
import "../i18n"; // initializes i18next for useTranslation

stubJsdomDialog();

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const okFetch = (body: string) =>
  vi.fn().mockResolvedValue({ ok: true, text: async () => body } as Response);

function renderAbout() {
  return render(
    <MemoryRouter>
      <AboutPage />
    </MemoryRouter>,
  );
}

describe("AboutPage (D3: /about)", () => {
  it("backs out to Settings", () => {
    vi.stubGlobal("fetch", okFetch("MIT LICENSES"));

    renderAbout();

    expect(
      screen.getByRole("link", { name: "Settings" }).getAttribute("href"),
    ).toBe("/settings");
  });

  it("with app history: the back arrow is a history-back, not a push", () => {
    vi.stubGlobal("fetch", okFetch("MIT LICENSES"));

    // /about is reachable only from Settings today, so the entry
    // behind it is /settings in practice; the distinct stub path
    // proves the click consumed history instead of pushing a new
    // /settings entry (the ping-pong bug).
    render(
      <MemoryRouter initialEntries={["/settings-stub", "/about"]}>
        <Routes>
          <Route path="/settings-stub" element={<p>settings-stub</p>} />
          <Route path="/settings" element={<p>pushed-settings</p>} />
          <Route path="/about" element={<AboutPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("link", { name: "Settings" }));

    expect(screen.getByText("settings-stub")).toBeTruthy();
  });

  it("web: version + fetched bundle licenses", async () => {
    vi.stubGlobal("fetch", okFetch("MIT LICENSES"));

    renderAbout();

    expect(await screen.findByText(/MIT LICENSES/)).toBeTruthy();
    expect(screen.getByText(/^Amphitheater \d/)).toBeTruthy(); // version line
  });

  it("missing licenses (dev build): honest copy, no fake text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false } as Response),
    );

    renderAbout();

    expect(await screen.findByText(/not available/i)).toBeTruthy();
  });
});
