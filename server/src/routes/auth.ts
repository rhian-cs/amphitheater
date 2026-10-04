import type { FastifyInstance } from "fastify";
import { fromNodeHeaders } from "better-auth/node";
import type { Auth } from "../auth.js";

/**
 * Better Auth's own route family (3b), mounted the documented Fastify
 * way: rebuild a Fetch Request from Fastify's parsed pieces and
 * forward auth.handler's Response verbatim (status, headers,
 * set-cookie included). Auth is JSON-only, so re-stringifying the
 * parsed body is lossless.
 */
export function registerAuthRoutes(
  app: FastifyInstance,
  auth: Auth,
): void {
  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    handler: async (request, reply) => {
      const url = new URL(request.url, `http://${request.headers.host}`);
      const init: RequestInit = {
        method: request.method,
        headers: fromNodeHeaders(request.headers),
        ...(request.body !== undefined
          ? { body: JSON.stringify(request.body) }
          : {}),
      };

      const response = await auth.handler(new Request(url, init));

      reply.status(response.status);
      response.headers.forEach((value: string, key: string) =>
        reply.header(key, value),
      );

      return reply.send(response.body ? await response.text() : null);
    },
  });
}
