/**
 * The desktop bridge contract (Task 5): what the Electron preload
 * exposes on `window.amphiDesktop`. This is the narrow, documented
 * interface between the shell and the client — the client never
 * touches Electron APIs directly, only this shape.
 *
 * Lives in shared (not client or desktop) because both sides compile
 * against it: the preload builds the object, the client consumes it.
 */

/** Capabilities the shell currently reports. Grows with 5b/5c. */
export interface DesktopBridge {
  /** Present only in the desktop shell — the detection flag. */
  readonly isDesktop: true;
  /** The shell's `process.platform` ("linux", "win32", "darwin"). */
  readonly platform: string;
  /** The shell package version. */
  readonly appVersion: string;
}

declare global {
  interface Window {
    /**
     * Set by the desktop shell's preload; undefined in every plain
     * browser. Check with `isDesktopClient()` (client/src/desktop.ts)
     * rather than poking this by hand.
     */
    readonly amphiDesktop?: DesktopBridge;
  }
}
