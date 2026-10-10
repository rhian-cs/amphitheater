/**
 * Where the shell's BrowserWindow icon lives.
 *
 * Linux is the v1 desktop target, and there the window icon is NOT
 * inherited from the package: without an explicit `icon`, the
 * taskbar/alt-tab shows Electron's default while the .desktop entry
 * (StartupWMClass) only covers app-grid launchers. So the window
 * gets the icon explicitly.
 *
 * Dev (workspace): `desktop/build/icon.png` — the brand logo at 512
 * (electron-builder's own lookup source).
 *
 * Packaged: `resources/icon.png` — electron-builder's
 * `extraResources` stages `build/icon.png` there (the same staging
 * pattern as the client bundle; the hicolor set inside the AppImage
 * is for desktop environments, not for the window at runtime).
 *
 * Pure so the packaged/dev split is unit-testable without Electron.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type IconPathDeps = {
  isPackaged: boolean;
  /** Electron's resources dir in a packaged app. */
  resourcesPath: string;
};

export function resolveIconPath(deps: IconPathDeps): string {
  if (deps.isPackaged) return join(deps.resourcesPath, "icon.png");
  // src/../build and dist/../build both land on desktop/build.
  return fileURLToPath(new URL("../build/icon.png", import.meta.url));
}
