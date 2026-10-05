/**
 * Resolving `app://` request paths into real files under the client
 * build. Kept pure (fs-free) so the traversal guard is unit-testable
 * without Electron.
 */
import { extname, join, normalize, resolve, sep } from "node:path";

export type AppFile =
  | { kind: "file"; path: string }
  | { kind: "spa"; path: string };

/**
 * Map an `app://` pathname to a file under `root` (the client build
 * dir). Extensionless paths are client-side routes → the SPA index
 * (same fallback the Fastify static route has; `/r/<id>` deep links
 * must work in the shell). Returns null for anything that tries to
 * escape `root` — the protocol handler serves nothing outside it.
 */
export function resolveAppFile(root: string, pathname: string): AppFile | null {
  // Decode before resolving: %2e%2e is still ".." to us, and the
  // guard below must see it.
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null; // malformed percent-encoding
  }

  // API paths are never SPA routes — the server's static handler
  // 404s them (JSON), and the shell must fail loud too. Serving
  // index.html with a 200 here would turn API errors into silent
  // HTML confusion.
  if (decoded === "/api" || decoded.startsWith("/api/")) {
    return null;
  }

  const cleaned = normalize(decoded);
  const under = join(root, cleaned);
  const absolute = resolve(under);

  // resolve() removes leading ".." segments against a rooted path,
  // so an escape attempt can only manifest as a prefix mismatch.
  const rootWithSep = resolve(root) + sep;
  if (absolute !== resolve(root) && !absolute.startsWith(rootWithSep)) {
    return null;
  }

  const isAsset = extname(absolute) !== "";

  // Extensionless → SPA fallback: every client-side route gets
  // index.html directly (same fallback the Fastify static route has;
  // /r/<id> deep links must work in the shell).
  return { kind: isAsset ? "file" : "spa", path: isAsset ? absolute : join(resolve(root), "index.html") };
}
