import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { canExecuteDurableLive } from '../src/services/order-intent-service';

const ENGINE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const INTEGRATION_DB_URL = process.env['INTEGRATION_DATABASE_URL'];
if (process.env['REQUIRE_INTEGRATION_DB'] === 'true' && !INTEGRATION_DB_URL) {
  throw new Error('INTEGRATION_DATABASE_URL must be set when REQUIRE_INTEGRATION_DB=true');
}

describe('S2.6 Runtime Safety Flags & Fail-Closed Config (R26-03)', () => {
  it('verifies runtime config defaults USE_DURABLE_ORDER_INTENTS=false and ENABLE_LIVE_TRADING=false in an isolated process', () => {
    const script = `
      import { config } from './src/config';
      import { canExecuteDurableLive } from './src/services/order-intent-service';
      console.log(JSON.stringify({
        useDurable: config.features.useDurableOrderIntents,
        enableLive: config.features.enableLiveTrading,
        canLive: canExecuteDurableLive(process.env),
      }));
    `;
    const res = Bun.spawnSync(['bun', '-e', script], {
      cwd: ENGINE_DIR,
      env: {
        PATH: process.env['PATH'] ?? '',
        DATABASE_URL: 'postgres://localhost:5432/dummy',
        JWT_SECRET: 'x'.repeat(32),
        ENCRYPTION_MASTER_KEY: 'a'.repeat(64),
      },
    });
    expect(res.exitCode).toBe(0);
    const parsed = JSON.parse(res.stdout.toString().trim()) as {
      useDurable: boolean;
      enableLive: boolean;
      canLive: boolean;
    };
    expect(parsed.useDurable).toBe(false);
    expect(parsed.enableLive).toBe(false);
    expect(parsed.canLive).toBe(false);
    expect(canExecuteDurableLive({ ENABLE_LIVE_TRADING: 'false', USE_DURABLE_ORDER_INTENTS: 'true' })).toBe(false);
  });

  it('fails closed when required secrets/DATABASE_URL are missing', () => {
    const res = Bun.spawnSync(['bun', '-e', "import './src/config';"], {
      cwd: ENGINE_DIR,
      env: { PATH: process.env['PATH'] ?? '' },
    });
    expect(res.exitCode).not.toBe(0);
  });
});

describe.skipIf(!INTEGRATION_DB_URL)('S2.6 OS Process Restart Emergency-Stop Proof (R26-05)', () => {
  let db: typeof import('../../api/src/db').db;
  let user: typeof import('../../api/src/db/better-auth-schema').user;
  let userId: string;

  beforeAll(async () => {
    process.env['DATABASE_URL'] = INTEGRATION_DB_URL;
    ({ db } = await import('../../api/src/db'));
    ({ user } = await import('../../api/src/db/better-auth-schema'));

    userId = crypto.randomUUID();
    await db.insert(user).values({
      id: userId,
      name: 'R26-05 Restart Trader',
      email: `r2605-${Date.now()}@test.local`,
      emailVerified: true,
    });
  });

  afterAll(async () => {
    if (db && userId) {
      await db.delete(user).where(eq(user.id, userId));
    }
  });

  it('persists emergencyStop across actual OS process termination and blocks new orders in a new OS process', () => {
    // Process 1: triggers emergencyStop and exits
    const proc1Script = `
      import { OrderIntentService } from './src/services/order-intent-service';
      import { SimulatedBrokerAdapter } from './src/services/simulated-broker';
      import { ReconciliationCoordinator } from './src/services/reconciliation-coordinator';
      const { db, pgClient } = await import('../api/src/db');
      const recon = new ReconciliationCoordinator(db, new OrderIntentService(db), new SimulatedBrokerAdapter());
      await recon.emergencyStop({
        userId: ${JSON.stringify(userId)},
        tradingAccountId: 'acct-r2605',
        executionMode: 'paper',
        fencingEpoch: 1,
        reason: 'OS process restart safety test',
      });
      await pgClient.end();
      process.exit(0);
    `;
    const p1 = Bun.spawnSync(['bun', '-e', proc1Script], {
      cwd: ENGINE_DIR,
      env: { ...process.env, DATABASE_URL: INTEGRATION_DB_URL! },
    });
    expect(p1.exitCode).toBe(0);

    // Process 2: fresh OS process boots, reads halt state, and rejects new order submission
    const proc2Script = `
      import { OrderIntentService } from './src/services/order-intent-service';
      import { SimulatedBrokerAdapter } from './src/services/simulated-broker';
      import { DurableExecutionCoordinator } from './src/services/durable-execution-coordinator';
      import { ReconciliationCoordinator, TradingHaltedError } from './src/services/reconciliation-coordinator';
      const { db, pgClient } = await import('../api/src/db');
      const intentSvc = new OrderIntentService(db);
      const broker = new SimulatedBrokerAdapter();
      const recon = new ReconciliationCoordinator(db, intentSvc, broker);
      const coord = new DurableExecutionCoordinator(intentSvc, broker);
      const halt = await recon.isTradingHalted(${JSON.stringify(userId)}, 'paper');
      let blocked = false;
      try {
        await coord.submitOrder({
          userId: ${JSON.stringify(userId)},
          tradingAccountId: 'acct-r2605',
          executionMode: 'paper',
          broker: 'simulated',
          idempotencyKey: 'r2605-blocked-' + Date.now(),
          optionSymbol: 'NIFTY24JAN24000CE',
          side: 'BUY',
          quantity: 75,
          limitPrice: '100.0000',
          fencingEpoch: 1,
          workerId: 'proc2',
          lotSize: 75,
          tickSize: '0.05',
          haltChecker: (u, m) => recon.isTradingHalted(u, m),
        });
      } catch (err) {
        blocked = err instanceof TradingHaltedError;
      }
      console.log(JSON.stringify({ halted: halt.halted, blocked }));
      await pgClient.end();
    `;
    const p2 = Bun.spawnSync(['bun', '-e', proc2Script], {
      cwd: ENGINE_DIR,
      env: { ...process.env, DATABASE_URL: INTEGRATION_DB_URL! },
    });
    expect(p2.exitCode).toBe(0);
    const out = JSON.parse(p2.stdout.toString().trim()) as { halted: boolean; blocked: boolean };
    expect(out.halted).toBe(true);
    expect(out.blocked).toBe(true);
  });
});
