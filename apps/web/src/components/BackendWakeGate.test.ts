import { describe, expect, it } from 'bun:test';
import { isHealthyHealthResponse } from './BackendWakeGate';

describe('BackendWakeGate R25-01 health response validation', () => {
  it('rejects HTTP 200 HTML suspension pages as unhealthy', async () => {
    const htmlRes = new Response(
      '<!DOCTYPE html><html><head><title>Service Suspended</title></head><body>This service has been suspended.</body></html>',
      {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      },
    );
    expect(await isHealthyHealthResponse(htmlRes)).toBe(false);
  });

  it('rejects JSON responses where status !== ok or db !== connected', async () => {
    const degraded = new Response(JSON.stringify({ status: 'degraded', db: 'disconnected' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
    expect(await isHealthyHealthResponse(degraded)).toBe(false);
  });

  it('accepts valid application/json health response with status=ok and db=connected', async () => {
    const healthy = new Response(JSON.stringify({ status: 'ok', db: 'connected' }), {
      status: 200,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
    expect(await isHealthyHealthResponse(healthy)).toBe(true);
  });
});
