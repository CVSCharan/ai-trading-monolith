import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'bun:test';
import {
  isBotPathBlocked,
  parseBotApiKeys,
  verifyBotBearerToken,
  verifyWebhookSignature,
} from './bot-auth';

describe('bot-auth service account & webhook security', () => {
  it('verifies valid Bearer token from BOT_API_KEY and rejects wrong tokens', () => {
    const keys = parseBotApiKeys({
      BOT_API_KEY: 'super-secret-bot-token-123',
      BOT_API_NAME: 'openbot',
      BOT_API_SCOPES: 'research:read,news:write',
    });

    const match = verifyBotBearerToken('Bearer super-secret-bot-token-123', keys);
    expect(match).not.toBeNull();
    expect(match?.name).toBe('openbot');
    expect(match?.scopes).toEqual(['research:read', 'news:write']);

    expect(verifyBotBearerToken('Bearer wrong-token', keys)).toBeNull();
    expect(verifyBotBearerToken('Basic dXNlcjpwYXNz', keys)).toBeNull();
  });

  it('fails closed on malformed BOT_API_KEYS JSON', () => {
    const keys = parseBotApiKeys({ BOT_API_KEYS: '{not-valid-json' });
    expect(keys).toEqual([]);
  });

  it('blocks live execution, broker auth, paper order, and user auth paths for bot tokens', () => {
    expect(isBotPathBlocked('/api/live/enable')).toBe(true);
    expect(isBotPathBlocked('/api/groww/connect')).toBe(true);
    expect(isBotPathBlocked('/api/upstox/connect')).toBe(true);
    expect(isBotPathBlocked('/api/paper/order')).toBe(true);
    expect(isBotPathBlocked('/api/auth/session')).toBe(true);
    expect(isBotPathBlocked('/api/user/profile')).toBe(true);

    expect(isBotPathBlocked('/api/news/brief')).toBe(false);
    expect(isBotPathBlocked('/api/market/regime')).toBe(false);
    expect(isBotPathBlocked('/api/backtest/run')).toBe(false);
    expect(isBotPathBlocked('/api/strategies')).toBe(false);
  });

  it('verifies HMAC-SHA256 webhook signature and rejects replay or tampered payloads', () => {
    const secret = 'webhook-secret-32-chars-minimum-xx';
    const ts = '1700000000';
    const body = JSON.stringify({ type: 'ping', source: 'n8n' });
    const sig = `sha256=${createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}`;

    expect(
      verifyWebhookSignature({
        secret,
        timestampHeader: ts,
        signatureHeader: sig,
        rawBody: body,
        nowSec: 1700000060,
      }),
    ).toEqual({ ok: true });

    // Outside ±300s replay window
    const expired = verifyWebhookSignature({
      secret,
      timestampHeader: ts,
      signatureHeader: sig,
      rawBody: body,
      nowSec: 1700001000,
    });
    expect(expired.ok).toBe(false);

    // Tampered body
    const tampered = verifyWebhookSignature({
      secret,
      timestampHeader: ts,
      signatureHeader: sig,
      rawBody: JSON.stringify({ type: 'ping', source: 'evil' }),
      nowSec: 1700000060,
    });
    expect(tampered.ok).toBe(false);
  });
});
