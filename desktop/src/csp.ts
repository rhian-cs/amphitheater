/**
 * The shell's Content-Security-Policy, applied to the client bundle
 * the `app://` protocol serves. One string, built in one place, so
 * the desktop story ("same client plus native powers") never grows a
 * second policy to drift.
 */

/**
 * Strict-by-default CSP for the desktop shell.
 *
 * - `default-src 'none'` — everything must be named explicitly.
 * - `connect-src http: https: ws: wss:` — the Jellyfin model: the
 *   user chooses the instance at runtime, so remote origins can't be
 *   enumerated — and can't be assumed https either (self-hosters run
 *   plain http on LANs and localhost; wss-only would lock those out).
 *   `blob:` is where mediasoup-client fetches its wasm bundle.
 * - `style-src 'unsafe-inline'` — React inline styles (Radix
 *   positioning, tile layout) need it; script-src stays clean.
 * - `media-src blob:` — MediaStream playback via srcObject isn't
 *   CSP-gated, this covers future blob playback paths.
 */
export const DESKTOP_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self' http: https: ws: wss: blob:",
  "media-src blob:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
].join("; ");

/**
 * Dev-only: DESKTOP_CSP plus inline scripts, because Vite's HMR
 * preamble is inline. Never used for the built bundle.
 */
export const DESKTOP_DEV_CSP = DESKTOP_CSP.replace(
  "script-src 'self'",
  "script-src 'self' 'unsafe-inline'",
);
