/**
 * Desktop-shell detection for the client. The bridge shape lives in
 * @amphi/shared/desktop (both ends compile against it); this is the
 * client's one sanctioned way to check for it.
 */
import type { DesktopBridge } from "@amphi/shared/desktop";

/** The bridge when running inside the Electron shell, else undefined. */
export function desktopBridge(): DesktopBridge | undefined {
  // Non-DOM contexts (node-environment tests) have no window at all.
  if (typeof window === "undefined") return undefined;

  return window.amphiDesktop;
}

/** True only inside the desktop shell. */
export function isDesktopClient(): boolean {
  return desktopBridge()?.isDesktop === true;
}
