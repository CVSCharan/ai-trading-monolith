import { afterEach, describe, expect, it, mock } from 'bun:test';
import pino from 'pino';
import { UpstoxClient } from '@groww-trading/shared';
import { SimulatedBrokerAdapter } from '../src/services/simulated-broker';

// Prevent importing apps/engine/src/index.ts from booting HTTP/DB during unit contract tests
mock.module('../src/index', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    update: () => ({ set: () => ({ where: async () => [] }) }),
  },
}));

const { GrowwClient } = await import('../src/services/groww-client');

const silentLogger = pino({ level: 'silent' });
const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('S2.6 UpstoxClient Mocked HTTP-Boundary Contracts (S26-B1)', () => {
  it('enforces read-only analytics token isolation (blocks placeOrder without fetch)', async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}');
    }) as unknown as typeof fetch;

    const readOnly = new UpstoxClient({ analyticsToken: 'analytics-only-jwt', accessToken: '', baseUrl: 'https://mock.upstox.local' });
    await expect(
      readOnly.placeOrder({
        symbol: 'NSE_FO|12345',
        side: 'BUY',
        quantity: 75,
        orderType: 'LIMIT',
        price: 150,
        product: 'INTRADAY',
      }),
    ).rejects.toThrow('UPSTOX_ACCESS_TOKEN is required');
    expect(fetchCalled).toBe(false);
  });

  it('verifies order placement, X-Algo-Name, cancel, and orderBook partial/unknown handling', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({
        url,
        method: init?.method ?? 'GET',
        headers: (init?.headers as Record<string, string>) ?? {},
        body: typeof init?.body === 'string' ? init.body : undefined,
      });

      if (url.endsWith('/v3/order/place')) {
        return new Response(JSON.stringify({ status: 'success', data: { order_id: 'UPX-1001' } }), { status: 200 });
      }
      if (url.includes('/v2/order/cancel')) {
        return new Response(JSON.stringify({ status: 'success', data: { order_id: 'UPX-1001' } }), { status: 200 });
      }
      if (url.endsWith('/v2/order/retrieve-all')) {
        return new Response(
          JSON.stringify({
            status: 'success',
            data: [
              {
                order_id: 'UPX-1001',
                tradingsymbol: 'NIFTY24JAN24000CE',
                transaction_type: 'BUY',
                quantity: 75,
                filled_quantity: 25,
                average_price: 149.5,
                status: 'open',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ status: 'error', errors: [{ message: 'Not found' }] }), { status: 404 });
    }) as unknown as typeof fetch;

    const client = new UpstoxClient({
      accessToken: 'upx-trade-jwt',
      algoName: 'AI_TRADER_ALGO',
      baseUrl: 'https://mock.upstox.local',
    });

    const placed = await client.placeOrder({
      symbol: 'NSE_FO|12345',
      side: 'BUY',
      quantity: 75,
      orderType: 'LIMIT',
      price: 150,
      product: 'INTRADAY',
    });
    expect(placed.orderId).toBe('UPX-1001');
    expect(placed.status).toBe('PENDING');
    expect(calls[0]?.headers['X-Algo-Name']).toBe('AI_TRADER_ALGO');

    const book = await client.getOrderBook();
    expect(book.length).toBe(1);
    expect(book[0]?.filledQuantity).toBe(25);

    expect(await client.cancelOrder('UPX-1001')).toBe(true);
  });

  it('handles 429 rate limit, 401 auth expiry, timeout, and malformed JSON fail-closed', async () => {
    const client = new UpstoxClient({ accessToken: 'upx-trade-jwt', baseUrl: 'https://mock.upstox.local' });

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status: 'error', errors: [{ message: 'Rate limit exceeded' }] }), {
        status: 429,
      })) as unknown as typeof fetch;
    await expect(client.getPositions()).rejects.toThrow('Rate limit exceeded');

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ status: 'error', errors: [{ message: 'Invalid token' }] }), {
        status: 401,
      })) as unknown as typeof fetch;
    await expect(client.getPositions()).rejects.toThrow('Invalid token');

    globalThis.fetch = (async () => {
      throw new Error('Network timeout after submission');
    }) as unknown as typeof fetch;
    await expect(
      client.placeOrder({
        symbol: 'NSE_FO|12345',
        side: 'BUY',
        quantity: 75,
        orderType: 'MARKET',
        product: 'INTRADAY',
      }),
    ).rejects.toThrow('Network timeout after submission');

    globalThis.fetch = (async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })) as unknown as typeof fetch;
    await expect(client.getPositions()).rejects.toThrow();
  });
});

describe('S2.6 GrowwClient Mocked HTTP-Boundary Contracts (S26-B1)', () => {
  it('deduplicates concurrent TOTP logins, sends X-Idempotency-Key & X-Algo-Name, and handles errors', async () => {
    let loginCalls = 0;
    const orderHeaders: Record<string, string>[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/v1/token/api/access')) {
        loginCalls++;
        return new Response(JSON.stringify({ access_token: 'groww-access-jwt', expires_in: 3600 }), { status: 200 });
      }
      if (url.endsWith('/v1/orders') && init?.method === 'POST') {
        orderHeaders.push((init.headers as Record<string, string>) ?? {});
        return new Response(JSON.stringify({ order_id: 'GRW-9001', status: 'OPEN' }), { status: 200 });
      }
      if (url.endsWith('/v1/orders/GRW-9001') && init?.method === 'DELETE') {
        return new Response(JSON.stringify({ status: 'CANCELLED' }), { status: 200 });
      }
      return new Response('Rate limited', { status: 429, statusText: 'Too Many Requests' });
    }) as unknown as typeof fetch;

    const client = new GrowwClient({ apiBaseUrl: 'https://mock.groww.local' }, silentLogger);
    // Inject TOTP credentials via private fields for isolated unit contract test
    (client as unknown as { totpToken: string; totpSecret: string }).totpToken = 'totp-jwt';
    (client as unknown as { totpToken: string; totpSecret: string }).totpSecret = 'JBSWY3DPEHPK3PXP';

    // Concurrent getAccessToken() calls must coalesce into a single TOTP login
    const tokens = await Promise.all([client.getAccessToken(), client.getAccessToken(), client.getAccessToken()]);
    expect(tokens).toEqual(['groww-access-jwt', 'groww-access-jwt', 'groww-access-jwt']);
    expect(loginCalls).toBe(1);

    const placed = (await client.placeOrder({
      symbol: 'NIFTY24JAN24000CE',
      exchange: 'NSE',
      quantity: 75,
      side: 'BUY',
      orderType: 'LIMIT',
      price: 150,
      product: 'MIS',
      validity: 'DAY',
      idempotencyKey: 'idem-grw-1',
    })) as { order_id: string };
    expect(placed.order_id).toBe('GRW-9001');
    expect(orderHeaders[0]?.['X-Idempotency-Key']).toBe('idem-grw-1');
    expect(orderHeaders[0]?.['X-Algo-Name']).toBeTruthy();

    await client.cancelOrder('GRW-9001');

    // 429 / rejection on getPositions
    await expect(client.getPositions()).rejects.toThrow('429');

    // R27-03: Malformed JSON, partial fill order history, and cancel failure
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/v1/orders') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify([{ order_id: 'GRW-9001', status: 'PARTIAL', filled_quantity: 25 }]), {
          status: 200,
        });
      }
      if (url.includes('/v1/orders/') && init?.method === 'DELETE') {
        return new Response('Order already filled', { status: 409, statusText: 'Conflict' });
      }
      return new Response('not-json', { status: 200 });
    }) as unknown as typeof fetch;

    const history = (await client.getOrderHistory()) as Array<{ order_id: string; filled_quantity: number }>;
    expect(history[0]?.filled_quantity).toBe(25);
    await expect(client.cancelOrder('GRW-9001')).rejects.toThrow('409');
    await expect(client.getFunds()).rejects.toThrow();
  });

  it('proves SimulatedBrokerAdapter (paper/shadow) never calls live HTTP fetch', async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response('{}');
    }) as unknown as typeof fetch;

    const sim = new SimulatedBrokerAdapter();
    await sim.placeOrder({
      symbol: 'NIFTY24JAN24000CE',
      side: 'BUY',
      quantity: 75,
      orderType: 'LIMIT',
      price: 150,
      product: 'INTRADAY',
    });
    expect(fetchCalled).toBe(false);
  });
});
