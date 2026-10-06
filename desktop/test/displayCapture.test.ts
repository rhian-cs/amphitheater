import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyCaptureSwitches,
  installDisplayCapture,
  isWayland,
  pickSourceWithMenu,
  type CaptureSource,
  type MenuLike,
  type MenuItemLike,
  type SessionLike,
} from "../src/relay/displayCapture.js";

const SAVED_SESSION_TYPE = process.env.XDG_SESSION_TYPE;
const SAVED_WAYLAND_DISPLAY = process.env.WAYLAND_DISPLAY;

afterEach(() => {
  process.env.XDG_SESSION_TYPE = SAVED_SESSION_TYPE;
  if (SAVED_WAYLAND_DISPLAY === undefined) delete process.env.WAYLAND_DISPLAY;
  else process.env.WAYLAND_DISPLAY = SAVED_WAYLAND_DISPLAY;
  vi.restoreAllMocks();
});

describe("isWayland", () => {
  it("detects wayland by session type or display", () => {
    delete process.env.WAYLAND_DISPLAY;
    process.env.XDG_SESSION_TYPE = "x11";
    expect(isWayland()).toBe(false);

    process.env.XDG_SESSION_TYPE = "wayland";
    expect(isWayland()).toBe(true);

    process.env.XDG_SESSION_TYPE = "x11";
    process.env.WAYLAND_DISPLAY = "wayland-0";
    expect(isWayland()).toBe(true);
  });
});

describe("applyCaptureSwitches", () => {
  it("sets the ozone + PipeWire capturer switches", () => {
    const appendSwitch = vi.fn();
    applyCaptureSwitches({ commandLine: { appendSwitch } });

    expect(appendSwitch).toHaveBeenCalledWith("ozone-platform-hint", "auto");
    expect(appendSwitch).toHaveBeenCalledWith(
      "enable-features",
      "WebRTCPipeWireCapturer",
    );
  });
});

describe("pickSourceWithMenu", () => {
  const SOURCES: CaptureSource[] = [
    { id: "1", name: "Screen 1" },
    { id: "2", name: "Terminal" },
  ];

  function fakeMenu() {
    let template: MenuItemLike[] = [];

    const menu = {
      buildFromTemplate(t: MenuItemLike[]) {
        template = t;
        return menu;
      },
      popup(_options: { callback?: () => void }) {},
    };

    return {
      menu: menu as MenuLike,
      template: () => template,
    };
  }

  it("builds one entry per source plus Cancel and resolves the pick", async () => {
    const { menu, template } = fakeMenu();

    const promise = pickSourceWithMenu(SOURCES, menu);

    const items = template();

    expect(items.map((i) => i.label)).toEqual([
      "Screen 1",
      "Terminal",
      undefined, // separator
      "Cancel",
    ]);
    expect(items[2]?.type).toBe("separator");

    items[1]?.click?.();
    await expect(promise).resolves.toEqual({ id: "2", name: "Terminal" });
  });

  it("resolves null on Cancel and on menu close — first settle wins", async () => {
    const { menu, template } = fakeMenu();

    const promise = pickSourceWithMenu(SOURCES, menu);

    template().at(-1)?.click?.(); // Cancel
    template().at(-1)?.click?.(); // late menu-close callback

    await expect(promise).resolves.toBeNull();
  });
});

describe("installDisplayCapture", () => {
  function fakeSession() {
    const handlers = {
      request: null as
        | ((wc: unknown, permission: string, cb: (ok: boolean) => void) => void)
        | null,
      check: null as ((wc: unknown, permission: string) => boolean) | null,
      displayMedia: null as
        | ((
            request: unknown,
            cb: (streams: { video?: { id: string; name: string } }) => void,
          ) => void)
        | null,
    };

    const ses: SessionLike = {
      setPermissionRequestHandler(handler) {
        handlers.request = handler;
      },
      setPermissionCheckHandler(handler) {
        handlers.check = handler;
      },
      setDisplayMediaRequestHandler(handler) {
        handlers.displayMedia = handler;
      },
    };

    return { ses, handlers };
  }

  function fakeCapturer(sources: CaptureSource[]) {
    return {
      getSources: vi.fn(async () => sources),
    };
  }

  it("allows only the shell's permission set", () => {
    const { ses, handlers } = fakeSession();

    installDisplayCapture({
      session: ses,
      desktopCapturer: fakeCapturer([]),
      Menu: {} as MenuLike,
    });

    for (const allowed of [
      "media",
      "display-capture",
      "clipboard-sanitized-write",
    ]) {
      handlers.request?.(null, allowed, (ok) => expect(ok).toBe(true));
      expect(handlers.check?.(null, allowed)).toBe(true);
    }

    for (const denied of ["geolocation", "notifications", "openExternal"]) {
      handlers.request?.(null, denied, (ok) => expect(ok).toBe(false));
      expect(handlers.check?.(null, denied)).toBe(false);
    }
  });

  it("denies the request when no source exists", async () => {
    const { ses, handlers } = fakeSession();
    const capturer = fakeCapturer([]);

    installDisplayCapture({
      session: ses,
      desktopCapturer: capturer,
      Menu: {} as MenuLike,
    });

    const callback = vi.fn();
    await handlers.displayMedia?.({}, callback);

    expect(callback).toHaveBeenCalledWith({});
    // Wayland pokes nothing: thumbnails are skipped on purpose.
    expect(capturer.getSources).toHaveBeenCalledWith({
      types: ["screen", "window"],
      thumbnailSize: { width: 0, height: 0 },
    });
  });

  it("denies (instead of throwing) when getSources fails — the cancelled Wayland portal", async () => {
    // The real-world bug this pins: on Wayland getSources drives a
    // portal session; cancelling the picker REJECTS it
    // ("Failed to get sources", screencast_portal.cc). An uncaught
    // throw means the display-media callback never runs and the
    // renderer's getDisplayMedia hangs on "Starting..." forever
    // (electron#47980: handler exceptions are not caught).
    const { ses, handlers } = fakeSession();
    const capturer = {
      getSources: vi.fn().mockRejectedValue(new Error("Failed to get sources.")),
    };

    installDisplayCapture({
      session: ses,
      desktopCapturer: capturer,
      Menu: {} as MenuLike,
    });

    const callback = vi.fn();
    await handlers.displayMedia?.({}, callback);

    expect(callback).toHaveBeenCalledWith({});
  });

  it("on Wayland, hands back the first source (the portal picks)", async () => {
    process.env.XDG_SESSION_TYPE = "wayland";
    delete process.env.WAYLAND_DISPLAY;

    const { ses, handlers } = fakeSession();

    installDisplayCapture({
      session: ses,
      desktopCapturer: fakeCapturer([
        { id: "screen:0", name: "ignore me, portal decides" },
      ]),
      Menu: {} as MenuLike,
    });

    const callback = vi.fn();
    await handlers.displayMedia?.({}, callback);

    expect(callback).toHaveBeenCalledWith({
      video: { id: "screen:0", name: "ignore me, portal decides" },
    });
  });

  it("elsewhere, the native menu decides (cancel denies)", async () => {
    process.env.XDG_SESSION_TYPE = "x11";
    delete process.env.WAYLAND_DISPLAY;

    const { ses, handlers } = fakeSession();
    let template: MenuItemLike[] = [];

    const menu: MenuLike = {
      buildFromTemplate(t: MenuItemLike[]) {
        template = t;
        return { popup() {} };
      },
    };

    installDisplayCapture({
      session: ses,
      desktopCapturer: fakeCapturer([{ id: "w:1", name: "Firefox" }]),
      Menu: menu,
    });

    const callback = vi.fn();
    const pending = handlers.displayMedia?.({}, callback);

    // The handler awaits getSources before the menu exists — flush
    // that microtask chain before clicking Cancel.
    await vi.waitFor(() => expect(template.length).toBeGreaterThan(0));
    template.at(-1)?.click?.(); // Cancel

    await pending;
    expect(callback).toHaveBeenCalledWith({});
  });
});
