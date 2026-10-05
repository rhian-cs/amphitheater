import { describe, expect, it } from "vitest";
import { trustedProxiesFromEnv } from "../src/auth.js";

// Task 8b: the deployment knob that keeps better-auth rate limiting
// per-client behind Caddy — parsing only; the better-auth wiring is
// covered by its own types and exercised in the container smoke.
describe("trustedProxiesFromEnv (8b)", () => {
  it("returns [] for unset, empty, and whitespace-only values", () => {
    expect(trustedProxiesFromEnv(undefined)).toEqual([]);
    expect(trustedProxiesFromEnv("")).toEqual([]);
    expect(trustedProxiesFromEnv(" , ")).toEqual([]);
  });

  it("splits commas and trims", () => {
    expect(trustedProxiesFromEnv("127.0.0.1, ::1")).toEqual([
      "127.0.0.1",
      "::1",
    ]);
  });

  it("keeps single entries as single-element lists", () => {
    expect(trustedProxiesFromEnv("127.0.0.1")).toEqual(["127.0.0.1"]);
  });
});
