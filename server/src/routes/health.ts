import type { FastifyInstance } from "fastify";
import { createRequire } from "node:module";
import type { HealthResponse } from "@amphi/shared/health";

const pkg = createRequire(import.meta.url)("../../../package.json") as {
  name: string;
  version: string;
};

/** Product name reported by /api/health (instance identity). */
export const INSTANCE_NAME = "amphitheater";

export function registerHealthRoute(app: FastifyInstance): void {
  app.get("/api/health", async (): Promise<HealthResponse> => {
    return {
      ok: true,
      name: INSTANCE_NAME,
      version: pkg.version,
      uptimeSec: Math.floor(process.uptime()),
    };
  });
}
