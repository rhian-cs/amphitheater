/**
 * Where the shell finds the built client bundle.
 *
 * Dev (workspace): `desktop/dist/../client/dist` — the pnpm
 * workspace layout, same as `pnpm --filter @amphi/desktop start`.
 *
 * Packaged: `resources/web` — electron-builder's `extraResources`
 * stages `client/dist` there (outside the asar: the bundle is plain
 * static files, and resources stay readable without asar fs
 * semantics).
 *
 * Pure so the packaged/dev split is unit-testable without Electron.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type ClientRootDeps = {
  isPackaged: boolean;
  /** Electron's resources dir in a packaged app. */
  resourcesPath: string;
};

export function resolveClientRoot(deps: ClientRootDeps): string {
  if (deps.isPackaged) return join(deps.resourcesPath, "web");
  return fileURLToPath(new URL("../../client/dist/", import.meta.url));
}
