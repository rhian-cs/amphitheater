import { describe, expect, it } from "vitest";
import { resolveClientRoot } from "../src/clientRoot.js";
import { isAbsolute, join } from "node:path";

describe("resolveClientRoot", () => {
  it("packaged: resources/web — staged by extraResources", () => {
    const root = resolveClientRoot({
      isPackaged: true,
      resourcesPath: "/opt/Amphitheater/resources",
    });
    expect(root).toBe(join("/opt/Amphitheater/resources", "web"));
  });

  it("dev: the workspace's client/dist beside desktop/dist", () => {
    const root = resolveClientRoot({
      isPackaged: false,
      resourcesPath: "/irrelevant/in/dev",
    });
    // Lexically inside the repo: <repo>/client/dist, derived from
    // THIS file's location (desktop/dist/../client/dist).
    expect(isAbsolute(root)).toBe(true);
    expect(root.endsWith(join("client", "dist") + "/")).toBe(true);
  });
});
