import { describe, expect, it } from "vitest";
import { resolveAppFile } from "../src/appProtocol.js";
import { resolve as resolvePath, sep } from "node:path";

const ROOT = "/opt/amphi/client/dist";
const ROOT_PREFIX = `${resolvePath(ROOT)}${sep}`;

describe("resolveAppFile", () => {
  it("maps the root to the SPA index", () => {
    expect(resolveAppFile(ROOT, "/")).toEqual({
      kind: "spa",
      path: `${ROOT}/index.html`,
    });
  });

  it("serves hashed assets as files", () => {
    expect(resolveAppFile(ROOT, "/assets/index-B2xQ.9f.js")).toEqual({
      kind: "file",
      path: `${ROOT}/assets/index-B2xQ.9f.js`,
    });
  });

  it("routes extensionless client routes to the SPA index", () => {
    // Deep links like /r/<id> must fall back to index.html, same as
    // the server's SPA fallback.
    expect(resolveAppFile(ROOT, "/r/0123456789abcdef")).toEqual({
      kind: "spa",
      path: `${ROOT}/index.html`,
    });
  });

  it("decodes percent-encoding before judging the path", () => {
    expect(resolveAppFile(ROOT, "/%72/index.html")).toEqual({
      kind: "file",
      path: `${ROOT}/r/index.html`,
    });
  });

  it("refuses malformed percent-encoding", () => {
    expect(resolveAppFile(ROOT, "/%zz")).toBeNull();
  });

  it("refuses API paths instead of serving the SPA index", () => {
    expect(resolveAppFile(ROOT, "/api/health")).toBeNull();
    expect(resolveAppFile(ROOT, "/api")).toBeNull();
  });

  it("keeps every hostile path inside the root", () => {
    // URL pathnames always start with "/", so normalize() collapses
    // ".." segments BEFORE the join — traversal lands harmlessly back
    // under the root (or is refused outright). The invariant that
    // matters: null, or inside ROOT. Never outside.
    const hostile = [
      "/../main.js",
      "/..%2f..%2fetc/passwd",
      "/assets/../../secret",
      "/%2e%2e%2f%2e%2e%2fetc%2fpasswd",
      "//etc/passwd",
      "/..",
    ];

    for (const pathname of hostile) {
      const result = resolveAppFile(ROOT, pathname);

      if (result !== null) {
        expect(result.path.startsWith(ROOT_PREFIX)).toBe(true);
      }
    }
  });
});
