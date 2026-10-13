/**
 * Dev-mode fallback for an unreachable Vite dev server.
 *
 * `pnpm dev:desktop` points the shell at the Vite dev server
 * (`AMPHI_DESKTOP_DEV_URL`), which a separate `pnpm dev:client`
 * terminal provides. When that terminal isn't running, the load dies
 * with ERR_CONNECTION_REFUSED and Electron would leave the window
 * blank — instead the shell shows a fallback page naming the problem
 * and keeps polling; the moment the dev server answers, the real
 * client loads on its own. Dev-only by construction: main.ts calls
 * into this solely on failures of the DEV_URL load. The packaged
 * shell loads the bundled client and has its own missing-bundle
 * dialog.
 *
 * The page is deliberately inert — inline styles, no scripts, no
 * requests; it ships as a data: URL, so nothing executes and nothing
 * is fetched before the client arrives (and no app:// route grows a
 * dev special case). Its copy is hardcoded like the shell's other
 * error dialogs: the client's i18n pipeline doesn't reach the main
 * process, and this screen never exists in a packaged build.
 */

const POLL_INTERVAL_MS = 2000;

/** Escape text for interpolation into HTML markup. */
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** The fallback page. Dark + amber to match the client's tokens. */
export function devFallbackHtml(devUrl: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Amphitheater — dev server not running</title>
<style>
  :root { color-scheme: dark; }
  body {
    margin: 0;
    min-height: 100vh;
    display: grid;
    place-items: center;
    background: #0a0a0a; /* the client's neutral-950 backdrop */
    color: #f5f5f5;
    font: 15px/1.6 system-ui, sans-serif;
  }
  main { max-width: 34rem; padding: 2rem; }
  h1 { font-size: 1.25rem; margin: 0 0 0.75rem; }
  p { margin: 0.5rem 0; color: #d4d4d4; }
  code {
    display: block;
    margin: 0.75rem 0;
    padding: 0.6rem 0.9rem;
    border-radius: 0.5rem;
    background: #1c1917;
    color: #fbbf24; /* primary (amber-400) */
    font: 0.95rem/1.4 ui-monospace, monospace;
  }
  .url { color: #a3a3a3; font-family: ui-monospace, monospace; }
</style>
</head>
<body>
<main>
  <h1>Dev server not running</h1>
  <p>The desktop shell is in dev mode, but nothing answered at
    <span class="url">${escapeHtml(devUrl)}</span>.</p>
  <p>Start the client dev server in another terminal:</p>
  <code>pnpm dev:client</code>
  <p>The shell loads it automatically once it's up.</p>
</main>
</body>
</html>`;
}

/** The fallback page as a loadable URL. */
export function devFallbackUrl(devUrl: string): string {
  return `data:text/html;charset=utf-8,${encodeURIComponent(devFallbackHtml(devUrl))}`;
}

/** Enough of fetch for the watch — any response (even 404) means
 *  the server is up; a rejection means it isn't. */
export type FetchLike = (url: string) => Promise<unknown>;

export type DevServerWatch = {
  fetchImpl: FetchLike;
  onUp: () => void;
  intervalMs?: number;
};

/**
 * Poll the dev URL until it answers, then call onUp once. Returns a
 * cancel function (window closed, watcher superseded). Silent by
 * design — the caller logs the state changes that matter.
 */
export function watchDevServer(
  devUrl: string,
  { fetchImpl, onUp, intervalMs = POLL_INTERVAL_MS }: DevServerWatch,
): () => void {
  let isStopped = false;
  let timer: ReturnType<typeof setInterval> | undefined;

  const stop = () => {
    isStopped = true;

    if (timer !== undefined) clearInterval(timer);
  };

  const tick = async () => {
    try {
      await fetchImpl(devUrl);
    } catch {
      return; // still down — the next tick tries again
    }

    // A late answer after stop() stays quiet, and one success ends
    // the watch: onUp is exactly-once.
    if (isStopped) return;

    stop();
    onUp();
  };

  timer = setInterval(() => void tick(), intervalMs);

  return stop;
}
