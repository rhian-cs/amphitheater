import { fromNodeHeaders } from "better-auth/node";
import type { FastifyRequest } from "fastify";
import type { Auth } from "./auth.js";

/**
 * The one Fastify→Better Auth session lookup: room creation's gate and
 * the admin API's guard both resolve identity through here.
 */
export async function readSession(auth: Auth, request: FastifyRequest) {
  return auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
}
