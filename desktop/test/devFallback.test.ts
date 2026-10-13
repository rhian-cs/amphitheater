import { describe, expect, it, vi } from "vitest";
import {
  devFallbackHtml,
  devFallbackUrl,
  watchDevServer,
} from "../src/devFallback.js";

const DEV = "http://localhost:5173/";

describe("devFallbackHtml", () => {
  it("names the unreachable URL and the command that fixes it", () => {
    const html = devFallbackHtml(DEV);

    expect(html).toContain("Dev server not running");
    expect(html).toContain(DEV);
    expect(html).toContain("pnpm dev:client");
  });

  it("escapes the URL so it cannot break out of the markup", () => {
    const html = devFallbackHtml(`http://host/?q=<script>&x=1`);

    expect(html).not.toContain("?q=<script>");
    expect(html).not.toContain("&x=1");
    expect(html).toContain("&#38;"); // the & in the query → numeric ref
  });

  it("stays inert: no scripts, no subresources", () => {
    const html = devFallbackHtml(DEV);

    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<link/i);
    expect(html).not.toMatch(/\bsrc=/i);
  });
});

describe("devFallbackUrl", () => {
  it("encodes the page as a data: URL", () => {
    const url = devFallbackUrl(DEV);

    expect(url.startsWith("data:text/html;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(url)).toContain("Dev server not running");
  });
});

describe("watchDevServer", () => {
  it("fires onUp exactly once, one interval after the server answers", async () => {
    vi.useFakeTimers();

    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error("refused"))
      .mockResolvedValueOnce({ status: 200 }); // any response = up
    const onUp = vi.fn();

    watchDevServer(DEV, { fetchImpl, onUp });

    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(onUp).not.toHaveBeenCalled(); // first probe was refused

    await vi.advanceTimersByTimeAsync(2000);
    expect(onUp).toHaveBeenCalledTimes(1);

    // Exactly-once: the watch ended with the success.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onUp).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });

  it("treats any response — even a 404 — as up", async () => {
    vi.useFakeTimers();

    const fetchImpl = vi.fn().mockResolvedValue({ status: 404 });
    const onUp = vi.fn();

    watchDevServer(DEV, { fetchImpl, onUp });

    await vi.advanceTimersByTimeAsync(2000);
    expect(onUp).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });

  it("keeps waiting while the connection is refused", async () => {
    vi.useFakeTimers();

    const fetchImpl = vi.fn().mockRejectedValue(new Error("refused"));
    const onUp = vi.fn();

    watchDevServer(DEV, { fetchImpl, onUp });

    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    expect(onUp).not.toHaveBeenCalled();

    vi.useRealTimers();
  });

  it("stays quiet after stop(), even for an in-flight probe", async () => {
    vi.useFakeTimers();

    const pending = { resolve: (_value: unknown) => {} };
    const fetchImpl = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          pending.resolve = resolve;
        }),
    );
    const onUp = vi.fn();

    const stop = watchDevServer(DEV, { fetchImpl, onUp });

    await vi.advanceTimersByTimeAsync(2000); // probe in flight
    stop();
    pending.resolve({}); // server answers after the cancel
    await vi.advanceTimersByTimeAsync(10_000);

    expect(onUp).not.toHaveBeenCalled();

    vi.useRealTimers();
  });
});
