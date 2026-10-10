import { describe, expect, it } from "vitest";
import { resolveIconPath } from "../src/iconPath.js";
import { isAbsolute, join } from "node:path";

describe("resolveIconPath", () => {
  it("packaged: resources/icon.png — staged by extraResources", () => {
    const icon = resolveIconPath({
      isPackaged: true,
      resourcesPath: "/opt/Amphitheater/resources",
    });
    expect(icon).toBe(join("/opt/Amphitheater/resources", "icon.png"));
  });

  it("dev: desktop/build/icon.png beside the compiled shell", () => {
    const icon = resolveIconPath({
      isPackaged: false,
      resourcesPath: "/irrelevant/in/dev",
    });
    // Lexically inside the repo: <repo>/desktop/build/icon.png,
    // derived from THIS file's location (desktop/src or dist).
    expect(isAbsolute(icon)).toBe(true);
    expect(icon.endsWith(join("desktop", "build", "icon.png"))).toBe(true);
  });
});
