/**
 * Which server this client talks to (Task 5b).
 *
 * Browsers are always same-origin: the SPA is served BY the instance,
 * so every /api path and the room ws are relative — exactly as before.
 * The desktop shell is the exception: it runs from app://shell and
 * must target the chosen instance, authenticating with the 3f bearer
 * token (cookies can't cross origins, and SameSite=Lax wouldn't ride
 * XHR anyway).
 *
 * Instance choice + tokens persist through the versioned storage
 * layer, never direct localStorage. Tokens are stored ONLY in the
 * desktop case — a browser keeps its httpOnly cookie session, and a
 * localStorage token would be an XSS downgrade for zero benefit.
 */
import { desktopBridge, isDesktopClient } from "./desktop";
import type { DesktopBridge } from "@amphi/shared/desktop";
import {
  createStore,
  safeLocalStorage,
  type StorageDeclaration,
} from "./storage";

/**
 * A usable instance URL → its origin ("https://host[:port]"): scheme
 * explicit and http(s), path/query stripped (origins are identities
 * here, not pages). Anything else → null.
 */
export function normalizeInstanceUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null; // unparseable (includes bare hosts without a scheme)
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  return url.origin;
}

// Audit L2: loopback never leaves the machine, so plain http there
// is as private as https. Off loopback it puts the bearer token on
// the wire in the clear — the chooser confirms those once, at add
// time. (URL.hostname keeps the brackets on IPv6.)
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** True when this instance origin would carry secrets in cleartext. */
export function isInsecureInstanceOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);

    return url.protocol === "http:" && !LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false; // not a URL we normalized — not ours to judge
  }
}

// Current-version envelopes are not re-validated by the storage layer
// (only migrations validate), so the consumer validates on use —
// currentInstanceOrigin() re-normalizes whatever it reads.
const instanceDeclaration: StorageDeclaration<string> = {
  key: "amphi.instance",
  entry: { version: 1, fallback: "" },
};

/**
 * The origin API calls target. "" means same-origin (every browser,
 * and the desktop before an instance is chosen).
 */
export function currentInstanceOrigin(): string {
  if (!isDesktopClient()) return "";

  return normalizeInstanceUrl(createStore(instanceDeclaration).read()) ?? "";
}

/** Remember the instance (desktop only). False if the URL is unusable. */
export function setInstance(url: string): boolean {
  const origin = normalizeInstanceUrl(url);

  if (!origin) return false;

  createStore(instanceDeclaration).write(origin);

  return true;
}

/** Forget the instance (back to first-run; desktop only). */
export function clearInstance(): void {
  createStore(instanceDeclaration).remove();
}

/**
 * Probe, and only on a healthy Amphitheater commit: remember + select
 * + reload. THE connect path — the picker's rows, its add form, and
 * the landing's foreign-link action all funnel here, because every
 * module-level decision reads the instance at load time (the 5b
 * switch story: committing means reloading). Callers own the waiting
 * UI; on "ok" this never returns to them — the page is gone.
 */
export async function connectInstance(origin: string): Promise<HealthVerdict> {
  const verdict = await probeInstance(origin);

  if (verdict === "ok") {
    rememberInstance(origin);
    setInstance(origin);
    window.location.reload();
  }

  return verdict;
}

/* ---- bearer tokens (3f → L1), one per instance --------------------- */

// One key per instance: switching instances never crosses token
// identities. In the desktop shell the vault is the bridge's
// safeStorage store (encrypted at rest under userData) — tokens
// never touch localStorage, which is plaintext inside the profile
// directory. Browsers never stored tokens at all (the capture in
// apiFetch only runs with an instance chosen, i.e. desktop) and
// read "" here.
const TOKEN_KEY_PREFIX = "amphi.authToken.";

const tokenDeclaration = (origin: string): StorageDeclaration<string> => ({
  key: `${TOKEN_KEY_PREFIX}${origin}`,
  entry: { version: 1, fallback: "" },
});

/**
 * Tokens from before the vault (audit L1) still sit in localStorage
 * envelopes. One migration per session — triggered by the first
 * token access — hands each to the bridge and forgets the
 * plaintext, so no request can observe a half-migrated store.
 * Best-effort: if the bridge refuses, the legacy value stays for
 * the next launch instead of failing every fetch.
 */
const legacyMigrations = new WeakMap<DesktopBridge, Promise<void>>();

function migrateLegacyTokens(bridge: DesktopBridge): Promise<void> {
  // The ONE sanctioned raw scan: key discovery. The envelope itself
  // still goes through the storage layer, both directions.
  const storage = safeLocalStorage();
  const keys =
    storage === null
      ? []
      : Object.keys(storage).filter((key) => key.startsWith(TOKEN_KEY_PREFIX));

  return Promise.all(
    keys.map(async (key) => {
      const origin = key.slice(TOKEN_KEY_PREFIX.length);
      const legacy = createStore(tokenDeclaration(origin)).read();

      if (legacy !== "") await bridge.storeAuthToken(origin, legacy);

      createStore(tokenDeclaration(origin)).remove();
    }),
  ).then(() => undefined);
}

function ensureLegacyTokensMigrated(bridge: DesktopBridge): Promise<void> {
  // Memoized per bridge — one real shell has exactly one, so this
  // is once per session in production.
  let migration = legacyMigrations.get(bridge);

  if (!migration) {
    migration = migrateLegacyTokens(bridge).catch(() => {
      // Leave the plaintext for the next launch; this session's
      // requests still work (they read whatever the vault has).
      legacyMigrations.delete(bridge);
    });
    legacyMigrations.set(bridge, migration);
  }

  return migration;
}

export async function readAuthToken(origin: string): Promise<string> {
  const bridge = desktopBridge();

  if (!bridge) return "";

  await ensureLegacyTokensMigrated(bridge);

  return bridge.getAuthToken(origin);
}

export async function storeAuthToken(
  origin: string,
  token: string,
): Promise<void> {
  const bridge = desktopBridge();

  if (!bridge) return;

  await ensureLegacyTokensMigrated(bridge);
  await bridge.storeAuthToken(origin, token);
}

export async function clearAuthToken(origin: string): Promise<void> {
  const bridge = desktopBridge();

  if (!bridge) return;

  await bridge.clearAuthToken(origin);
}

/* ---- saved instances (Minecraft-style server list) ---------------- */

const instancesDeclaration: StorageDeclaration<string[]> = {
  key: "amphi.instances",
  entry: { version: 1, fallback: [] },
};

/**
 * The saved-instance list, most-recently-used first. Entries are
 * validated on use like every read here — tampered junk is dropped,
 * never trusted.
 */
export function listInstances(): string[] {
  return createStore(instancesDeclaration)
    .read()
    .filter((origin) => normalizeInstanceUrl(origin) === origin);
}

/** Add (or move to front). The chosen instance always belongs here. */
export function rememberInstance(origin: string): void {
  createStore(instancesDeclaration).write([
    origin,
    ...listInstances().filter((o) => o !== origin),
  ]);
}

export function forgetInstance(origin: string): void {
  createStore(instancesDeclaration).write(
    listInstances().filter((o) => o !== origin),
  );
}

/* ---- health probe -------------------------------------------------- */

/** Reachability timeout — a LAN instance answers far faster. */
export const HEALTH_TIMEOUT_MS = 5_000;

export type HealthVerdict = "ok" | "unreachable" | "notAmphitheater";

/**
 * Ask an origin "are you Amphitheater, and alive?" — the first-run
 * choice and the boot-time reachability check share one probe. Plain
 * fetch on purpose: apiFetch targets the *stored* instance, and this
 * call is what decides whether that store gets written.
 */
export async function probeInstance(origin: string): Promise<HealthVerdict> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

  try {
    // The custom header forces a CORS preflight on cross-origin
    // calls — the exact path real traffic takes from the shell. A
    // door that serves /api/health but can't pass a preflight (a
    // dev-server proxy, say) would pass a plain probe and then break
    // on every real call; it fails here instead, at pick time.
    const res = await fetch(`${origin}/api/health`, {
      signal: controller.signal,
      headers: { "x-amphi-probe": "1" },
    });

    if (!res.ok) return "unreachable";

    // Any server can 200; only Amphitheater introduces itself.
    const health = (await res.json()) as { name?: string };

    return health.name === "amphitheater" ? "ok" : "notAmphitheater";
  } catch {
    return "unreachable";
  } finally {
    clearTimeout(timer);
  }
}

/* ---- fetch + ws plumbing ------------------------------------------ */

function resolveUrl(input: string | URL, origin: string): string {
  const raw = input.toString();

  // Absolute (better-auth with a baseURL) — already aimed correctly.
  if (/^https?:\/\//i.test(raw)) return raw;

  return origin === "" ? raw : `${origin}${raw}`;
}

/**
 * fetch for every server call this client makes (REST via api.ts AND
 * better-auth via customFetch): same-origin requests pass through
 * byte-identical; desktop requests target the chosen instance with
 * the bearer token attached. A set-auth-token response header (3f
 * sign-in) is captured into the instance's token slot — desktop only,
 * so browsers never persist tokens.
 */
/** Same-origin passthrough: identical input, identical arity. */
function passthroughFetch(
  input: string | URL | Request,
  url: string,
  init: RequestInit | undefined,
): Promise<Response> {
  if (input instanceof Request) return fetch(input);

  // One arg when the caller passed no init — exact-arg tests pin
  // this call shape, and no caller should suddenly see an init.
  return init === undefined ? fetch(url) : fetch(url, init);
}

/** Desktop call to the instance: bearer token attached. */
function authorizedFetch(
  input: string | URL | Request,
  url: string,
  init: RequestInit | undefined,
  token: string,
): Promise<Response> {
  if (input instanceof Request) {
    // A Request owns its headers — clone with ours merged in.
    return fetch(
      new Request(input, {
        headers: { ...input.headers, Authorization: `Bearer ${token}` },
      }),
    );
  }

  return fetch(url, {
    ...init,
    headers: { ...init?.headers, Authorization: `Bearer ${token}` },
  });
}

export async function apiFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const origin = currentInstanceOrigin();

  // better-auth passes strings/URLs; a Request carries its own URL —
  // route both shapes to the instance when one is chosen.
  const url = input instanceof Request ? input.url : resolveUrl(input, origin);

  // Desktop only: no token means byte-identical passthrough for
  // every same-origin caller.
  const token = origin === "" ? "" : await readAuthToken(origin);

  const res =
    token === ""
      ? await passthroughFetch(input, url, init)
      : await authorizedFetch(input, url, init, token);

  if (origin !== "") {
    const fresh = res.headers.get("set-auth-token");

    if (fresh !== null) await storeAuthToken(origin, fresh);
  }

  return res;
}

/** The room HTTP URL for an api path, same-origin or instance-relative
 * (the leave receipt's ride, ROOM4b — apiFetch is async/token-bound,
 * an unload beacon must issue synchronously). */
export function httpUrlFor(path: string): string {
  const instance = currentInstanceOrigin();

  return instance !== "" ? `${instance}${path}` : path;
}

/** The room ws URL for an api path, same-origin or instance-relative. */
export function wsUrlFor(path: string): string {
  const instance = currentInstanceOrigin();

  if (instance !== "") {
    // http→ws, https→wss; keeps the port.
    return `${instance.replace(/^http/, "ws")}${path}`;
  }

  const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";

  return `${scheme}//${window.location.host}${path}`;
}
