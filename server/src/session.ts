import { fromNodeHeaders } from "better-auth/node";
import type { FastifyRequest } from "fastify";
import type { Auth } from "./auth.js";

/**
 * The one Better Auth session seam. Every identity question funnels
 * through here — HTTP routes via `readSession` (room creation's gate,
 * the admin API's guard), ws join credentials via the resolver below —
 * so "session → user shape, or null" is written exactly once.
 */

/** The Fastify road: full session (role included) behind a request. */
export async function readSession(auth: Auth, request: FastifyRequest) {
  return auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
}

/**
 * The ws-join road (audit L3): resolves join credentials to the
 * account they belong to — the same sessions HTTP auth accepts, read
 * through whichever header the joining client could offer (the
 * desktop's bearer token in the join frame, or the browser's session
 * cookie on the ws upgrade). The returned shape matches roomWs's
 * structural resolver on purpose (that file never imports better-auth);
 * app.ts just names this factory.
 */
export function createJoinIdentityResolver(
  auth: Auth,
): (
  headers: { authorization?: string; cookie?: string },
) => Promise<{ name: string; username: string } | null> {
  return async (headers) => {
    const session = await auth.api.getSession({ headers });

    return session === null
      ? null
      : {
          name: session.user.name,
          // better-auth types username optional (not every account
          // strategy has one); accountWireName validates it before
          // use regardless.
          username: session.user.username ?? "",
        };
  };
}
