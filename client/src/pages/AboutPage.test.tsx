// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesktopBridge as Bridge } from "@amphi/shared/desktop";
import { fakeDesktopBridge } from "../testing/fakeDesktopBridge";
import { stubJsdomDialog } from "../testing/jsdomDialog";
import { AboutPage } from "./AboutPage";
import "../i18n"; // initializes i18next for useTranslation

stubJsdomDialog();

afterEach(() => {
  cleanup();
  delete (window as { amphiDesktop?: Bridge }).amphiDesktop;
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

  it("web: version + fetched bundle licenses, no desktop sections", async () => {
    vi.stubGlobal("fetch", okFetch("MIT LICENSES"));

    renderAbout();

    expect(await screen.findByText(/MIT LICENSES/)).toBeTruthy();
    expect(screen.getByText(/^Amphitheater \d/)).toBeTruthy(); // version line
    // Desktop-only surfaces stay hidden in a plain browser.
    expect(screen.queryByText(/shell/u)).toBeNull();
    expect(screen.queryByText("Electron & Chromium")).toBeNull();
    expect(screen.queryByText("Relay-derived modules")).toBeNull();
  });

  it("missing licenses (dev build): honest copy, no fake text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false } as Response));

    renderAbout();

    expect(await screen.findByText(/not available/i)).toBeTruthy();
  });

  it("desktop: shell version, notices over the bridge, curated credits", async () => {
    vi.stubGlobal("fetch", okFetch("BUNDLE-LICENSES"));
    (window as { amphiDesktop?: Bridge }).amphiDesktop = fakeDesktopBridge({
      appVersion: "9.9.9",
      getDesktopNotices: async () => "SHELL-NOTICES",
    });

    renderAbout();

    expect(await screen.findByText(/shell 9\.9\.9/)).toBeTruthy();
    expect(await screen.findByText(/SHELL-NOTICES/)).toBeTruthy();
    // The curated layer renders — scanner-invisible attribution is
    // the point of the About page in the shell.
    expect(screen.getByText("Electron & Chromium")).toBeTruthy();
    expect(screen.getByText("Relay-derived modules")).toBeTruthy();
  });
});
