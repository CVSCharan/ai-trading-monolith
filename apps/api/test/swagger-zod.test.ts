import { describe, expect, it } from 'bun:test';
import { Elysia } from 'elysia';
import { swagger } from '@elysiajs/swagger';
import { z } from 'zod';

describe('Release A Swagger + Zod v4 runtime compatibility', () => {
  it('initializes @elysiajs/swagger with zod@4.6.x without @scalar/types z.function().returns crash', async () => {
    const schema = z.object({ riskParams: z.record(z.string(), z.unknown()).default({}) });
    expect(schema.parse({}).riskParams).toEqual({});

    const app = new Elysia()
      .use(swagger({ path: '/api-docs' }))
      .get('/health', () => ({ status: 'ok' }));

    const res = await app.handle(new Request('http://localhost/health'));
    expect(res.status).toBe(200);
  });
});
