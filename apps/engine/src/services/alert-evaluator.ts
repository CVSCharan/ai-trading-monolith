// ============================================
// Price Alert Evaluator Service (ALERTS-001 / GAP-32)
// Real-time tick evaluation for user price alerts
// ============================================

import type pino from 'pino';
import { eq } from 'drizzle-orm';
import { priceAlerts, type PriceAlertRow } from '../../../api/src/db/schema';
import type { AlertingService } from './alerting';

export interface AlertTriggerEvent {
  type: 'PRICE_ALERT_TRIGGERED';
  alertId: string;
  symbol: string;
  condition: string;
  targetPrice: number;
  currentPrice: number;
  triggeredAt: string;
  userId: string;
}

export type AlertNotifyCallback = (
  channel: string,
  payload: unknown,
  userId?: string,
) => void | Promise<void>;

export class AlertEvaluatorService {
  private logger: pino.Logger;
  private activeAlerts = new Map<string, PriceAlertRow[]>();
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private isRefreshing = false;

  constructor(
    private db: any,
    logger: pino.Logger,
    private alerting?: AlertingService,
    private notifyFn?: AlertNotifyCallback,
  ) {
    this.logger = logger.child({ component: 'AlertEvaluatorService' });
  }

  async start(intervalMs = 30_000): Promise<void> {
    await this.refreshAlerts();
    if (!this.refreshTimer && intervalMs > 0) {
      this.refreshTimer = setInterval(() => {
        void this.refreshAlerts();
      }, intervalMs);
    }
    this.logger.info({ activeCount: this.getActiveAlertCount() }, 'AlertEvaluatorService started');
  }

  stop(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    this.logger.info('AlertEvaluatorService stopped');
  }

  async refreshAlerts(): Promise<void> {
    if (this.isRefreshing) return;
    this.isRefreshing = true;
    try {
      if (!this.db || typeof this.db.select !== 'function') return;
      const rows = (await this.db
        .select()
        .from(priceAlerts)
        .where(eq(priceAlerts.isActive, true))) as PriceAlertRow[];

      const map = new Map<string, PriceAlertRow[]>();
      for (const row of rows) {
        const sym = row.symbol.trim().toUpperCase();
        if (!map.has(sym)) map.set(sym, []);
        map.get(sym)!.push(row);
      }
      this.activeAlerts = map;
      this.logger.debug({ count: rows.length }, 'Refreshed active price alerts');
    } catch (err) {
      this.logger.warn({ err }, 'Failed to refresh active price alerts');
    } finally {
      this.isRefreshing = false;
    }
  }

  async evaluateTick(tick: {
    symbol?: string;
    instrumentKey?: string;
    ltp: number;
  }): Promise<AlertTriggerEvent[]> {
    if (!tick || typeof tick.ltp !== 'number' || isNaN(tick.ltp) || tick.ltp <= 0) {
      return [];
    }

    const symbolsToCheck = new Set<string>();
    if (tick.symbol) symbolsToCheck.add(tick.symbol.trim().toUpperCase());
    if (tick.instrumentKey) {
      symbolsToCheck.add(tick.instrumentKey.trim().toUpperCase());
      const parts = tick.instrumentKey.split('|');
      if (parts[1]) symbolsToCheck.add(parts[1].trim().toUpperCase());
      if (tick.instrumentKey === 'NSE_INDEX|Nifty 50') symbolsToCheck.add('NIFTY');
      if (tick.instrumentKey === 'NSE_INDEX|Nifty Bank') symbolsToCheck.add('BANKNIFTY');
    }

    const triggeredEvents: AlertTriggerEvent[] = [];

    for (const sym of symbolsToCheck) {
      const alerts = this.activeAlerts.get(sym);
      if (!alerts || alerts.length === 0) continue;

      const remaining: PriceAlertRow[] = [];

      for (const alert of alerts) {
        const target = parseFloat(alert.targetPrice);
        const condition = alert.condition?.toUpperCase() ?? 'ABOVE';
        const isTriggered =
          (condition === 'ABOVE' && tick.ltp >= target) ||
          (condition === 'BELOW' && tick.ltp <= target);

        if (isTriggered) {
          const now = new Date();
          const evt: AlertTriggerEvent = {
            type: 'PRICE_ALERT_TRIGGERED',
            alertId: alert.id,
            symbol: alert.symbol,
            condition,
            targetPrice: target,
            currentPrice: tick.ltp,
            triggeredAt: now.toISOString(),
            userId: alert.userId,
          };
          triggeredEvents.push(evt);

          // Update active status in DB
          try {
            if (this.db && typeof this.db.update === 'function') {
              await this.db
                .update(priceAlerts)
                .set({ isActive: false, triggeredAt: now })
                .where(eq(priceAlerts.id, alert.id));
            }
          } catch (err) {
            this.logger.error({ err, alertId: alert.id }, 'Failed to mark price alert as triggered in DB');
          }

          // Structured Telegram / Logger notification
          if (this.alerting) {
            void this.alerting.sendAlert({
              severity: 'INFO',
              event: 'PRICE_ALERT_TRIGGERED',
              userId: alert.userId,
              message: `Price Alert: ${alert.symbol} hit ₹${tick.ltp.toFixed(2)} (${condition} ₹${target.toFixed(2)})`,
              metadata: {
                alertId: alert.id,
                symbol: alert.symbol,
                condition,
                targetPrice: target,
                currentPrice: tick.ltp,
              },
            });
          }

          // Dispatched via WebSocket & inter-process Postgres notify
          if (this.notifyFn) {
            try {
              void this.notifyFn('price_alerts', evt, alert.userId);
            } catch (err) {
              this.logger.warn({ err, alertId: alert.id }, 'Failed to dispatch alert notification');
            }
          }
        } else {
          remaining.push(alert);
        }
      }

      if (remaining.length > 0) {
        this.activeAlerts.set(sym, remaining);
      } else {
        this.activeAlerts.delete(sym);
      }
    }

    return triggeredEvents;
  }

  getActiveAlertCount(): number {
    let count = 0;
    for (const arr of this.activeAlerts.values()) {
      count += arr.length;
    }
    return count;
  }
}
