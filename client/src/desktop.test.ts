// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { desktopBridge, isDesktopClient } from "./desktop";
import type { DesktopBridge as Bridge } from "@amphi/shared/desktop";
import { fakeDesktopBridge } from "./testing/fakeDesktopBridge";

afterEach(() => {
  delete (window as { amphiDesktop?: Bridge }).amphiDesktop;
});

describe("desktop shell detection", () => {
  it("reports absent outside the shell", () => {
    expect(isDesktopClient()).toBe(false);
    expect(desktopBridge()).toBeUndefined();
  });

  it("reports present when the preload exposed the bridge", () => {
    (window as { amphiDesktop?: Bridge }).amphiDesktop = fakeDesktopBridge(
      { appVersion: "0.0.0" },
    );

    expect(isDesktopClient()).toBe(true);
    expect(desktopBridge()?.platform).toBe("linux");
  });
});
