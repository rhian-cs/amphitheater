import helmet from '@fastify/helmet';
import Fastify, { type FastifyInstance } from 'fastify';
import { createRequire } from 'node:module';
import type { HealthResponse } from '@amphi/shared';

const pkg = createRequire(import.meta.url)('../package.json') as {
  name: string;
  version: string;
};

/** Product name reported by /api/health (instance identity). */
export const INSTANCE_NAME = 'amphitheater';

/**
 * Builds the Fastify app without listening — what app.inject() tests use.
 * index.ts owns listening; everything else registers here.
 */
export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? 'info' },
  });

  await app.register(helmet);

  app.get('/api/health', async (): Promise<HealthResponse> => {
    return {
      ok: true,
      name: INSTANCE_NAME,
      version: pkg.version,
      uptimeSec: Math.floor(process.uptime()),
    };
  });

  return app;
}
