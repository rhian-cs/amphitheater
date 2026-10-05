// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesktopBridge as Bridge } from "@amphi/shared/desktop";
import { fakeDesktopBridge } from "../testing/fakeDesktopBridge";
import { AboutCard } from "./AboutCard";
import "../i18n"; // initializes i18next for useTranslation

afterEach(() => {
  cleanup();
  delete (window as { amphiDesktop?: Bridge }).amphiDesktop;
  vi.unstubAllGlobals();
});

const okFetch = (body: string) =>
  vi.fn().mockResolvedValue({ ok: true, text: async () => body } as Response);

describe("AboutCard", () => {
  it("web: version + fetched bundle licenses, no desktop sections", async () => {
    vi.stubGlobal("fetch", okFetch("MIT LICENSES"));

    render(<AboutCard />);

    expect(await screen.findByText(/MIT LICENSES/)).toBeTruthy();
    expect(screen.getByText(/Amphitheater/)).toBeTruthy();
    // Desktop-only surfaces stay hidden in a plain browser.
    expect(screen.queryByText(/shell/u)).toBeNull();
    expect(screen.queryByText("Electron & Chromium")).toBeNull();
    expect(screen.queryByText("Relay-derived modules")).toBeNull();
  });

  it("missing licenses (dev build): honest copy, no fake text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false } as Response));

    render(<AboutCard />);

    expect(
      await screen.findByText(/not available/i),
    ).toBeTruthy();
  });

  it("desktop: shell version, notices over the bridge, curated credits", async () => {
    vi.stubGlobal("fetch", okFetch("BUNDLE-LICENSES"));
    (window as { amphiDesktop?: Bridge }).amphiDesktop = fakeDesktopBridge({
      appVersion: "9.9.9",
      getDesktopNotices: async () => "SHELL-NOTICES",
    });

    render(<AboutCard />);

    expect(await screen.findByText(/shell 9\.9\.9/)).toBeTruthy();
    expect(await screen.findByText(/SHELL-NOTICES/)).toBeTruthy();
    // The curated layer renders — scanner-invisible attribution is
    // the point of the About card in the shell.
    expect(screen.getByText("Electron & Chromium")).toBeTruthy();
    expect(screen.getByText("Relay-derived modules")).toBeTruthy();
  });
});
