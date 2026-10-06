/**
 * Screen capture for the desktop shell — derived from the upstream
 * Relay project's desktop client (client/src/main/index.ts +
 * platform.ts). See ATTRIBUTION.md in this directory.
 *
 * Narrow interface (core code touches nothing else here):
 *   applyCaptureSwitches(app)   — call once, before app ready
 *   installDisplayCapture(...)  — call once, after app ready
 *
 * What it solves: Electron's getDisplayMedia() needs a main-process
 * handler to resolve at all, and on Wayland the capture must route
 * through the xdg-desktop-portal PipeWire picker (this is what makes
 * screen/window sharing work where the browser portal path fails).
 */

/** True when running under a Wayland session (portal-based capture). */
export function isWayland(): boolean {
  const sessionType = process.env.XDG_SESSION_TYPE ?? null;
  return sessionType === "wayland" || !!process.env.WAYLAND_DISPLAY;
}

/**
 * Command-line switches, before app 'ready'. Mirrors Relay:
 * - ozone-platform-hint=auto: run as a native Wayland client under
 *   Wayland (X11 otherwise) so getDisplayMedia() uses the portal,
 *   not X11 capture.
 * - WebRTCPipeWireCapturer: the PipeWire-based desktop capturer
 *   (explicit so capture never silently falls back to the broken
 *   X11 path).
 *
 * Not carried over from Relay: autoplay-policy=no-user-gesture-required
 * — Electron's default already allows it, and our tiles start muted
 * by design, so the switch said nothing true.
 */
export function applyCaptureSwitches(app: AppLike): void {
  app.commandLine.appendSwitch("ozone-platform-hint", "auto");
  app.commandLine.appendSwitch("enable-features", "WebRTCPipeWireCapturer");
}

/** Structural stand-ins so tests fake Electron without loading it. */
export interface AppLike {
  commandLine: { appendSwitch(name: string, value?: string): void };
}

export interface CaptureSource {
  id: string;
  name: string;
}

export interface MenuItemLike {
  label?: string;
  type?: "separator";
  click?: () => void;
}

export interface MenuLike {
  buildFromTemplate(template: MenuItemLike[]): {
    popup(options: { callback?: () => void }): void;
  };
}

export interface DesktopCapturerLike {
  getSources(options: {
    types: Array<"screen" | "window">;
    thumbnailSize: { width: number; height: number };
  }): Promise<CaptureSource[]>;
}

export interface SessionLike {
  setPermissionRequestHandler(
    handler: (
      webContents: unknown,
      permission: string,
      callback: (allowed: boolean) => void,
    ) => void,
  ): void;
  setPermissionCheckHandler(
    handler: (webContents: unknown, permission: string) => boolean,
  ): void;
  setDisplayMediaRequestHandler(
    handler: (
      request: unknown,
      callback: (streams: { video?: { id: string; name: string } }) => void,
    ) => void,
  ): void;
}

/** Permissions the shell's pages may hold. Nothing else, ever. */
const ALLOWED_PERMISSIONS = new Set([
  "media",
  "audioCapture",
  "videoCapture",
  "display-capture",
  "fullscreen",
  // The one-time-password card copies its secret to the clipboard —
  // without this, navigator.clipboard.writeText silently no-ops.
  "clipboard-sanitized-write",
]);

/** Native source menu for non-Wayland platforms (X11/Windows/macOS). */
export function pickSourceWithMenu(
  sources: CaptureSource[],
  Menu: MenuLike,
): Promise<CaptureSource | null> {
  return new Promise((resolve) => {
    // First settle wins, whether that's a pick, Cancel, or the menu
    // closing — one guard instead of three races.
    let settled = false;

    const finish = (source: CaptureSource | null) => {
      if (!settled) {
        settled = true;
        resolve(source);
      }
    };

    const template: MenuItemLike[] = sources.map((source) => ({
      label: source.name,
      click: () => finish(source),
    }));
    template.push(
      { type: "separator" },
      { label: "Cancel", click: () => finish(null) },
    );

    Menu.buildFromTemplate(template).popup({ callback: () => finish(null) });
  });
}

/**
 * Permissions + the display-media request handler.
 *
 * On Wayland any source is just a handle — the portal opens its own
 * picker when capture begins. Thumbnails are skipped (width/height 0):
 * they poke the portal on Wayland and caused a broken preview / 5s
 * timeout in Relay. We never attach loopback audio here: screen audio
 * on Linux comes from the per-app audio module (5c), not this path.
 */
export function installDisplayCapture(deps: {
  session: SessionLike;
  desktopCapturer: DesktopCapturerLike;
  Menu: MenuLike;
}): void {
  const { session, desktopCapturer, Menu } = deps;

  session.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(ALLOWED_PERMISSIONS.has(permission));
  });
  session.setPermissionCheckHandler((_wc, permission) =>
    ALLOWED_PERMISSIONS.has(permission),
  );

  session.setDisplayMediaRequestHandler(async (_request, callback) => {
    let sources: CaptureSource[];

    try {
      sources = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: { width: 0, height: 0 },
      });
    } catch (err) {
      // On Wayland getSources drives a portal session itself; a
      // cancelled picker makes it REJECT ("Failed to get sources" —
      // the screencast_portal.cc errors). An uncaught throw here
      // means the callback never runs, and the renderer's
      // getDisplayMedia hangs forever — Electron does not catch
      // handler exceptions (electron#47980). Deny instead: the
      // renderer sees a dismissed picker and returns to idle.
      console.warn("[desktop] capture sources failed:", err);
      callback({});

      return;
    }

    if (sources.length === 0) {
      callback({});
      return;
    }

    const source = isWayland()
      ? sources[0]
      : await pickSourceWithMenu(sources, Menu);

    // A capture that begins or fails to begin is a state change.
    console.log(
      source
        ? `[desktop] capture source: ${source.name}`
        : "[desktop] capture source: none (cancelled)",
    );
    callback(source ? { video: { id: source.id, name: source.name } } : {});
  });
}
