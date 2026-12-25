import http from 'node:http';
import { describe, expect, it } from 'bun:test';
import { Elysia } from 'elysia';
import { cors } from '@elysiajs/cors';
import { isOriginAllowed } from '../src/utils/cors-policy';

function createTestCorsApp(nodeEnv: string) {
  const envPolicy = {
    frontendUrl: 'https://ai-trader.charan-cvs.dev',
    betterAuthUrl: 'https://ai-trader-api-jpl9.onrender.com',
    nodeEnv,
  };
  return new Elysia()
    .use(
      cors({
        origin: (request) => isOriginAllowed(request.headers.get('origin'), envPolicy),
        credentials: true,
        methods: ['GET', 'POST', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
      }),
    )
    .get('/health', () => ({ ok: true }));
}

function sendHttp(
  port: number,
  method: string,
  headers: Record<string, string>,
): Promise<{ status: number; headers: http.IncomingHttpHeaders }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: '/health', method, headers },
      (res) => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

describe.skipIf(typeof window !== 'undefined')('HTTP CORS middleware enforcement', () => {
  it('allows exact production origin with credentials and rejects evil/null/wildcard origins', async () => {
    const app = createTestCorsApp('production').listen(0);
    const port = app.server!.port!;
    try {
      const validRes = await sendHttp(port, 'GET', { Origin: 'https://ai-trader.charan-cvs.dev' });
      expect(validRes.status).toBe(200);
      expect(validRes.headers['access-control-allow-origin']).toBe('https://ai-trader.charan-cvs.dev');
      expect(validRes.headers['access-control-allow-credentials']).toBe('true');

      for (const badOrigin of [
        'https://evil-attacker.vercel.app',
        'https://evil-probe.invalid',
        'null',
        'http://ai-trader.charan-cvs.dev',
      ]) {
        const badRes = await sendHttp(port, 'GET', { Origin: badOrigin });
        expect(badRes.headers['access-control-allow-origin']).toBeUndefined();
      }
    } finally {
      await app.stop();
    }
  });

  it('handles preflight OPTIONS requests fail-closed', async () => {
    const app = createTestCorsApp('production').listen(0);
    const port = app.server!.port!;
    try {
      const validPreflight = await sendHttp(port, 'OPTIONS', {
        Origin: 'https://ai-trader.charan-cvs.dev',
        'Access-Control-Request-Method': 'POST',
      });
      expect(validPreflight.headers['access-control-allow-origin']).toBe('https://ai-trader.charan-cvs.dev');

      const evilPreflight = await sendHttp(port, 'OPTIONS', {
        Origin: 'https://evil-attacker.vercel.app',
        'Access-Control-Request-Method': 'POST',
      });
      expect(evilPreflight.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      await app.stop();
    }
  });
});
