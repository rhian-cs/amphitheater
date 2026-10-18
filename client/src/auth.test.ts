// @vitest-environment jsdom
/**
 * Pins the createAuthClient wiring (SESSION2): the session's
 * focus refetch is disabled in BOTH construction branches. The flag
 * is library-read config — the honest unit surface is what we hand
 * better-auth, exercised once per branch (browser picker-state and
 * desktop-instance) via a fresh module evaluation.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const constructed: Record<string, unknown>[] = [];
const environment = { desktop: false, instanceOrigin: "" };

vi.mock("better-auth/react", () => ({
  createAuthClient: (options: unknown) => {
    constructed.push(options as Record<string, unknown>);

    return {};
  },
}));

vi.mock("./desktop", () => ({
  isDesktopClient: () => environment.desktop,
}));

vi.mock("./instance", () => ({
  apiFetch: vi.fn(),
  clearAuthToken: vi.fn(),
  currentInstanceOrigin: () => environment.instanceOrigin,
}));

beforeEach(() => {
  constructed.length = 0;
  environment.desktop = false;
  environment.instanceOrigin = "";
  vi.resetModules();
});

describe("auth client wiring", () => {
  it("disables the session focus refetch in the browser branch", async () => {
    await import("./auth");

    expect(constructed).toHaveLength(1);
    expect(constructed[0]).toMatchObject({
      sessionOptions: { refetchOnWindowFocus: false },
    });
  });

  it("disables the session focus refetch in the desktop-instance branch too", async () => {
    environment.desktop = true;
    environment.instanceOrigin = "https://amphi.test";

    await import("./auth");

    expect(constructed).toHaveLength(1);
    expect(constructed[0]).toMatchObject({
      baseURL: "https://amphi.test",
      sessionOptions: { refetchOnWindowFocus: false },
    });
  });
});
