import { describe, expect, it, vi } from "vitest";
import {
  installNavigationGuard,
  isAllowedNavigation,
  type WebContentsLike,
} from "../src/navigationGuard.js";

const SHELL = "app://shell/";

describe("isAllowedNavigation", () => {
  it("allows any document under the shell origin", () => {
    expect(isAllowedNavigation("app://shell/", [SHELL])).toBe(true);
    expect(isAllowedNavigation("app://shell/r/abcd1234", [SHELL])).toBe(true);
  });

  it("refuses other schemes and look-alike hosts", () => {
    expect(isAllowedNavigation("https://evil.example/", [SHELL])).toBe(false);
    // A sibling host is not the shell host: prefixes end in "/".
    expect(isAllowedNavigation("app://shell.evil/", [SHELL])).toBe(false);
    expect(isAllowedNavigation("app://shellfish/", [SHELL])).toBe(false);
    expect(isAllowedNavigation("file:///etc/passwd", [SHELL])).toBe(false);
    expect(isAllowedNavigation("", [SHELL])).toBe(false);
  });

  it("admits the dev server only when its prefix is configured", () => {
    const DEV = "http://localhost:5173/";

    expect(isAllowedNavigation(DEV, [SHELL])).toBe(false);
    expect(isAllowedNavigation(`${DEV}r/x`, [SHELL, DEV])).toBe(true);
    expect(
      isAllowedNavigation("http://localhost:5174/", [SHELL, DEV]),
    ).toBe(false);
  });
});

/** A fake WebContents that records what install wired up. */
function fakeContents() {
  const openHandlers: ((details: { url: string }) => unknown)[] = [];
  const listeners = new Map<string, (...args: unknown[]) => void>();

  const contents = {
    setWindowOpenHandler(handler: (details: { url: string }) => unknown) {
      openHandlers.push(handler);
    },
    on(eventName: string, listener: (...args: unknown[]) => void) {
      listeners.set(eventName, listener);
    },
  };

  return { contents: contents as unknown as WebContentsLike, openHandlers, listeners };
}

describe("installNavigationGuard", () => {
  it("denies every window.open", () => {
    const { contents, openHandlers } = fakeContents();
    installNavigationGuard(contents, { allowedPrefixes: [SHELL] });

    expect(openHandlers).toHaveLength(1);
    expect(openHandlers[0]?.({ url: "https://evil.example/" })).toEqual({
      action: "deny",
    });
  });

  it("cancels off-origin navigations and logs them; shell ones pass", () => {
    const { contents, listeners } = fakeContents();
    const log = vi.fn();
    installNavigationGuard(contents, { allowedPrefixes: [SHELL], log });

    const denied = { preventDefault: vi.fn() };
    listeners.get("will-navigate")?.(denied, "https://evil.example/");
    expect(denied.preventDefault).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith(
      "navigation denied: https://evil.example/",
    );

    const allowed = { preventDefault: vi.fn() };
    listeners.get("will-navigate")?.(allowed, "app://shell/r/x");
    expect(allowed.preventDefault).not.toHaveBeenCalled();
  });

  it("cancels webview attaches", () => {
    const { contents, listeners } = fakeContents();
    const log = vi.fn();
    installNavigationGuard(contents, { allowedPrefixes: [SHELL], log });

    const denied = { preventDefault: vi.fn() };
    listeners.get("will-attach-webview")?.(denied);
    expect(denied.preventDefault).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledWith("webview attach denied");
  });
});
