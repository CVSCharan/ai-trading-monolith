import { describe, expect, test, mock } from 'bun:test';
import pino from 'pino';
import { AlertEvaluatorService, type AlertTriggerEvent } from '../src/services/alert-evaluator';
import type { PriceAlertRow } from '../../../api/src/db/schema';

describe('AlertEvaluatorService (ALERTS-001 / GAP-32)', () => {
  const logger = pino({ level: 'silent' });

  test('refreshes active alerts, triggers ABOVE condition, updates DB and notifies', async () => {
    const mockAlerts: PriceAlertRow[] = [
      {
        id: 'alert-1',
        userId: 'usr-42',
        symbol: 'NIFTY',
        condition: 'ABOVE',
        targetPrice: '24500.00',
        isActive: true,
        triggeredAt: null,
        createdAt: new Date(),
      },
      {
        id: 'alert-2',
        userId: 'usr-42',
        symbol: 'RELIANCE',
        condition: 'BELOW',
        targetPrice: '2800.00',
        isActive: true,
        triggeredAt: null,
        createdAt: new Date(),
      },
    ];

    const updatedRows: Array<{ id: string; isActive: boolean; triggeredAt: Date }> = [];
    const mockDb = {
      select: () => ({
        from: () => ({
          where: async () => [...mockAlerts],
        }),
      }),
      update: () => ({
        set: (values: { isActive: boolean; triggeredAt: Date }) => ({
          where: async () => {
            updatedRows.push({ id: 'alert-1', ...values });
          },
        }),
      }),
    };

    const sentAlerts: any[] = [];
    const mockAlerting: any = {
      sendAlert: async (payload: any) => sentAlerts.push(payload),
    };

    const wsDispatches: Array<{ channel: string; payload: any; userId?: string }> = [];
    const mockNotify = (channel: string, payload: any, userId?: string) => {
      wsDispatches.push({ channel, payload, userId });
    };

    const service = new AlertEvaluatorService(mockDb, logger, mockAlerting, mockNotify);
    await service.start(0);

    expect(service.getActiveAlertCount()).toBe(2);

    // 1. Tick below target: should not trigger
    const noTriggers = await service.evaluateTick({ symbol: 'NIFTY', ltp: 24450 });
    expect(noTriggers.length).toBe(0);
    expect(wsDispatches.length).toBe(0);
    expect(service.getActiveAlertCount()).toBe(2);

    // 2. Tick at/above target: triggers alert-1
    const triggers = await service.evaluateTick({ symbol: 'NIFTY', ltp: 24510 });
    expect(triggers.length).toBe(1);
    expect(triggers[0]?.alertId).toBe('alert-1');
    expect(triggers[0]?.currentPrice).toBe(24510);
    expect(triggers[0]?.condition).toBe('ABOVE');
    expect(triggers[0]?.userId).toBe('usr-42');

    // DB update verified
    expect(updatedRows.length).toBe(1);
    expect(updatedRows[0]?.isActive).toBe(false);

    // Telegram/Structured alert dispatched
    expect(sentAlerts.length).toBe(1);
    expect(sentAlerts[0]?.event).toBe('PRICE_ALERT_TRIGGERED');
    expect(sentAlerts[0]?.userId).toBe('usr-42');

    // WS notification dispatched
    expect(wsDispatches.length).toBe(1);
    expect(wsDispatches[0]?.channel).toBe('price_alerts');
    expect(wsDispatches[0]?.userId).toBe('usr-42');

    // Active alert count decremented; subsequent ticks don't re-trigger
    expect(service.getActiveAlertCount()).toBe(1);
    const recheck = await service.evaluateTick({ symbol: 'NIFTY', ltp: 24550 });
    expect(recheck.length).toBe(0);

    service.stop();
  });

  test('evaluates BELOW condition and resolves instrumentKey index aliases', async () => {
    const mockAlerts: PriceAlertRow[] = [
      {
        id: 'alert-3',
        userId: 'usr-99',
        symbol: 'NIFTY',
        condition: 'BELOW',
        targetPrice: '24000.00',
        isActive: true,
        triggeredAt: null,
        createdAt: new Date(),
      },
    ];

    const mockDb = {
      select: () => ({
        from: () => ({
          where: async () => [...mockAlerts],
        }),
      }),
      update: () => ({
        set: () => ({
          where: async () => {},
        }),
      }),
    };

    const dispatches: any[] = [];
    const service = new AlertEvaluatorService(
      mockDb,
      logger,
      undefined,
      (channel, payload, userId) => dispatches.push({ channel, payload, userId })
    );
    await service.refreshAlerts();

    // Ingest tick with full Upstox instrumentKey 'NSE_INDEX|Nifty 50'
    const res = await service.evaluateTick({
      instrumentKey: 'NSE_INDEX|Nifty 50',
      ltp: 23980,
    });

    expect(res.length).toBe(1);
    expect(res[0]?.alertId).toBe('alert-3');
    expect(res[0]?.symbol).toBe('NIFTY');
    expect(res[0]?.currentPrice).toBe(23980);
    expect(dispatches.length).toBe(1);
    expect(dispatches[0]?.channel).toBe('price_alerts');
    expect(dispatches[0]?.userId).toBe('usr-99');
  });

  test('ignores invalid and non-positive ticks safely', async () => {
    const service = new AlertEvaluatorService(null, logger);
    expect(await service.evaluateTick({ symbol: 'NIFTY', ltp: -100 })).toEqual([]);
    expect(await service.evaluateTick({ symbol: 'NIFTY', ltp: NaN })).toEqual([]);
    expect(await service.evaluateTick(null as any)).toEqual([]);
  });
});
