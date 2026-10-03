import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

// Test output stays clean; runtime logging is unaffected (env knob).
process.env.LOG_LEVEL = 'silent';

describe('GET /api/health', () => {
  it('returns instance identity (name + version)', async () => {
    const app = await buildApp();
    const res = await app.inject({ method: 'GET', url: '/api/health' });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.ok).toBe(true);
    expect(body.name).toBe('amphitheater');
    expect(typeof body.version).toBe('string');
    expect(body.version).not.toBe('');
    expect(Number.isFinite(body.uptimeSec)).toBe(true);

    await app.close();
  });

  it('carries security headers on every response', async () => {
    const app = await buildApp();
    const res = await app.inject({ method: 'GET', url: '/api/health' });

    expect(res.headers['x-content-type-options']).toBe('nosniff');

    await app.close();
  });
});
