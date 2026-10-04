import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Where the built SPA lives in a full checkout. */
const DEFAULT_CLIENT_DIST = fileURLToPath(
  new URL("../../../client/dist", import.meta.url),
);

/**
 * Serves a built SPA alongside the API — the @fastify/static README's
 * SPA recipe, with the two guards an API+SPA server needs. Caching
 * policy per the recipe: hashed assets are immutable for 30 days; the
 * shell (fallback and /) is never cached, so deploys go live on reload.
 *
 * Returns false (and does nothing) when no build exists — dev and unit
 * tests run API-only and never need client/dist.
 */
export async function registerStaticSpa(
  app: FastifyInstance,
  clientDist: string = DEFAULT_CLIENT_DIST,
): Promise<boolean> {
  if (!existsSync(clientDist)) {
    app.log.info("static: no client build — API-only mode");

    return false;
  }

  await app.register(fastifyStatic, {
    root: clientDist,
    maxAge: "30d",
    immutable: true,
  });

  // The static plugin would hand / its index-file policy — the shell
  // must stay uncached (exposeHeadRoute covers HEAD for free).
  app.get("/", (_request, reply) => {
    reply.header("cache-control", "no-cache");

    return reply.sendFile("index.html", { cacheControl: false });
  });

  app.setNotFoundHandler((request, reply) => {
    const isApi = request.url.startsWith("/api");
    const isPageLoad = request.method === "GET" || request.method === "HEAD";

    if (isApi || !isPageLoad) {
      return reply.code(404).send({ error: "not found" });
    }

    // Client-side routes (/r/<id>) get the app shell, uncached.
    reply.header("cache-control", "no-cache");

    return reply.sendFile("index.html", { cacheControl: false });
  });

  app.log.info({ clientDist }, "static: serving client build");

  return true;
}
