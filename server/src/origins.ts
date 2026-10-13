/**
 * Origins allowed beyond same-host, shared by the ws origin gate and
 * Better Auth's trustedOrigins (one knob, one meaning). The documented
 * dev client is Vite on :5173 — localhost, IPv4, and the IPv6 form
 * Vite's default bind actually produces. Harmless in production:
 * nothing else can claim localhost. Extendable via AMPHI_ALLOWED_ORIGINS.
 */
export const DEV_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://[::1]:5173",
] as const;

/**
 * The desktop shell's fixed origin (Task 5): the Electron app serves
 * the client from its own app://shell protocol, so every cross-origin
 * gate (CORS, the ws origin gate, Better Auth's trustedOrigins) sees
 * exactly this string. Ours, constant, unclaimable by web content —
 * allowed everywhere the dev Vite origins are.
 */
export const DESKTOP_ALLOWED_ORIGINS = ["app://shell"] as const;

export function extraOriginsFromEnv(
  env: { AMPHI_ALLOWED_ORIGINS?: string } = process.env,
): string[] {
  return (env.AMPHI_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

/**
 * Origins allowed to receive the set-auth-token hand-off (audit M2).
 * Better Auth's bearer plugin mirrors every fresh session cookie into
 * a set-auth-token response header — the one PLAINTEXT copy of the
 * token (the cookie is httpOnly) — and a same-origin browser page can
 * read response headers too: a hypothetical XSS in the SPA could
 * harvest it at sign-in. The hand-off exists for the desktop shell
 * (cookies can't cross app://shell), so it is scoped to exactly the
 * shell origin plus the dev Vite origins. Web origins — env extras
 * included — authenticate by cookie and never need it. Origin is a
 * browser-forbidden header, so a page cannot forge its way in.
 */
export function isTokenHandoffOrigin(origin: string | undefined): boolean {
  if (origin === undefined) return false;

  const handoffOrigins: readonly string[] = [
    ...DESKTOP_ALLOWED_ORIGINS,
    ...DEV_ALLOWED_ORIGINS,
  ];

  return handoffOrigins.includes(origin);
}
