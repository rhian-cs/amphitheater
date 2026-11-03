// @vitest-environment jsdom
/**
 * Pins the createAuthClient wiring (SESSION2): the session's focus
 * refetch is disabled. The flag is library-read config — the honest
 * unit surface is what we hand better-auth, exercised via a fresh
 * module evaluation.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const constructed: Record<string, unknown>[] = [];

vi.mock("better-auth/react", () => ({
  createAuthClient: (options: unknown) => {
    constructed.push(options as Record<string, unknown>);

    return {};
  },
}));

beforeEach(() => {
  constructed.length = 0;
  vi.resetModules();
});

describe("auth client wiring", () => {
  it("disables the session focus refetch and names no baseURL", async () => {
    await import("./auth");

    expect(constructed).toHaveLength(1);
    expect(constructed[0]).toMatchObject({
      sessionOptions: { refetchOnWindowFocus: false },
    });
    expect(constructed[0]).not.toHaveProperty("baseURL");
  });
});
