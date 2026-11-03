/**
 * Same-origin server plumbing for the browser client. The SPA is
 * served BY the instance it talks to, so every /api path and the room
 * ws are relative — dev rides the Vite proxy, production rides the
 * Fastify static server. (The desktop instance model — chosen origin,
 * bearer vault, probe/picker — died with the shell at DR3; browsers
 * were always same-origin.)
 */

/**
 * fetch for every server call this client makes (REST via api.ts AND
 * better-auth via customFetch): byte-identical passthrough.
 */
export async function apiFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  if (input instanceof Request) return fetch(input);

  // One arg when the caller passed no init — exact-arg tests pin
  // this call shape, and no caller should suddenly see an init.
  return init === undefined ? fetch(input) : fetch(input, init);
}

/** The room ws URL for an api path: ws/wss mirrors the page. */
export function wsUrlFor(path: string): string {
  const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";

  return `${scheme}//${window.location.host}${path}`;
}
