/**
 * Navigation lockdown for the shell window.
 *
 * Why this exists: the renderer is privileged. The preload bridge is
 * attached to it, and the desktop CSP only covers `app://` responses
 * (the protocol handler sets it per response — a document from any
 * other origin ships with whatever CSP that origin gives it). So the
 * window must never show a document the app didn't bundle, and that
 * has to be enforced, not assumed: one rule at the webContents level
 * makes "remote content in the privileged window" impossible even
 * via paths nobody wired up (a link dropped on the window, a future
 * regression, markup some page manages to inject).
 *
 * Narrow interface (core code touches nothing else here):
 *   isAllowedNavigation(url, prefixes)  — pure predicate
 *   installNavigationGuard(contents)    — wire it after window creation
 *
 * What routes through here: renderer-initiated document navigations
 * only (location.href assignments, form submits, dropped links).
 * loadURL/reload/history.pushState never emit `will-navigate`, so the
 * app's own loads — START_URL, dev HMR reloads, connectInstance's
 * location.reload() — are untouched by construction.
 */

/** Structural stand-ins so tests fake Electron without loading it. */
export interface PreventableEventLike {
  preventDefault(): void;
}

export interface WebContentsLike {
  setWindowOpenHandler(
    handler: (details: { url: string }) => { action: "deny" },
  ): void;
  on(
    eventName: "will-navigate",
    listener: (event: PreventableEventLike, url: string) => void,
  ): void;
  on(
    eventName: "will-attach-webview",
    listener: (event: PreventableEventLike) => void,
  ): void;
}

export type NavigationGuardOptions = {
  /** URL prefixes the window may navigate within — `app://shell/`,
   *  plus the Vite dev server's origin in dev mode. Prefix, not
   *  origin: the URL parser reports opaque origins for non-special
   *  schemes like app://. Prefixes end in "/", so a sibling host
   *  (app://shell.evil/) can never match. */
  allowedPrefixes: readonly string[];
  log?: (message: string) => void;
};

/** True when url stays inside one of the allowed prefixes. */
export function isAllowedNavigation(
  url: string,
  allowedPrefixes: readonly string[],
): boolean {
  return allowedPrefixes.some((prefix) => url.startsWith(prefix));
}

export function installNavigationGuard(
  contents: WebContentsLike,
  options: NavigationGuardOptions,
): void {
  const { allowedPrefixes, log = () => {} } = options;

  // No popups exist in this app; deny the mechanism entirely rather
  // than allow-list per URL. External links, if ever wanted, belong
  // to shell.openExternal inside this handler — never a real window.
  contents.setWindowOpenHandler(() => ({ action: "deny" }));

  contents.on("will-navigate", (event, url) => {
    if (isAllowedNavigation(url, allowedPrefixes)) return;

    event.preventDefault();
    log(`navigation denied: ${url}`);
  });

  // webviewTag is off; this keeps the escape hatch closed even if
  // that pref ever gets flipped — a webview would re-open every
  // bypass this file seals.
  contents.on("will-attach-webview", (event) => {
    event.preventDefault();
    log("webview attach denied");
  });
}
