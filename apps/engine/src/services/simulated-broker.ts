import type { BrokerOrderRequest, BrokerOrderResult } from '@groww-trading/shared';

export type SimulatorFaultMode =
  | 'NORMAL'
  | 'IMMEDIATE_FILL'
  | 'REJECT'
  | 'TIMEOUT_BEFORE_ACCEPT'
  | 'TIMEOUT_AFTER_ACCEPT'
  | 'EVENTUAL_CONSISTENCY_DELAY'
  | 'BROKER_UNAVAILABLE';

export interface SimulatedOrderRecord {
  orderId: string;
  clientOrderId?: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  filledQuantity: number;
  avgPrice: number;
  status: 'OPEN' | 'PARTIAL' | 'COMPLETE' | 'REJECTED' | 'CANCELLED';
  visibleAfterPoll: number;
}

export class SimulatedTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SimulatedTimeoutError';
  }
}

/**
 * Deterministic in-memory broker simulator for S2.1/S2.2 fault-injection testing.
 * Never accesses real broker endpoints or credentials.
 */
export class SimulatedBrokerAdapter {
  readonly name = 'simulated' as const;
  private faultMode: SimulatorFaultMode = 'NORMAL';
  private orders = new Map<string, SimulatedOrderRecord>();
  private clientOrderIndex = new Map<string, string>();
  private orderSeq = 0;
  private pollCount = 0;
  public submissionCount = 0;

  setFaultMode(mode: SimulatorFaultMode): void {
    this.faultMode = mode;
  }

  reset(): void {
    this.orders.clear();
    this.clientOrderIndex.clear();
    this.orderSeq = 0;
    this.pollCount = 0;
    this.submissionCount = 0;
    this.faultMode = 'NORMAL';
  }

  async placeOrder(order: BrokerOrderRequest & { clientOrderId?: string }): Promise<BrokerOrderResult> {
    this.submissionCount++;

    if (this.faultMode === 'BROKER_UNAVAILABLE') {
      throw new Error('503 Service Unavailable (simulated)');
    }
    if (this.faultMode === 'TIMEOUT_BEFORE_ACCEPT') {
      throw new SimulatedTimeoutError('Simulated network timeout before broker acceptance');
    }

    const orderId = `SIM-${++this.orderSeq}`;
    const isImmediateFill = this.faultMode === 'IMMEDIATE_FILL';
    const isRejected = this.faultMode === 'REJECT';

    const record: SimulatedOrderRecord = {
      orderId,
      clientOrderId: order.clientOrderId,
      symbol: order.symbol,
      side: order.side,
      quantity: order.quantity,
      filledQuantity: isImmediateFill ? order.quantity : 0,
      avgPrice: order.price ?? 100,
      status: isRejected ? 'REJECTED' : isImmediateFill ? 'COMPLETE' : 'OPEN',
      visibleAfterPoll: this.faultMode === 'EVENTUAL_CONSISTENCY_DELAY' ? this.pollCount + 2 : 0,
    };

    this.orders.set(orderId, record);
    if (order.clientOrderId) {
      this.clientOrderIndex.set(order.clientOrderId, orderId);
    }

    if (this.faultMode === 'TIMEOUT_AFTER_ACCEPT') {
      throw new SimulatedTimeoutError('Simulated network timeout after broker acceptance');
    }

    return {
      orderId,
      status: isRejected ? 'REJECTED' : isImmediateFill ? 'COMPLETE' : 'PENDING',
    };
  }

  async cancelOrder(orderId: string): Promise<boolean> {
    const rec = this.orders.get(orderId);
    if (!rec) return false;
    if (rec.status === 'COMPLETE') return false;
    rec.status = 'CANCELLED';
    return true;
  }

  async getOrderBook(): Promise<SimulatedOrderRecord[]> {
    this.pollCount++;
    return Array.from(this.orders.values()).filter((o) => this.pollCount >= o.visibleAfterPoll);
  }

  getOrderByClientId(clientOrderId: string): SimulatedOrderRecord | undefined {
    const id = this.clientOrderIndex.get(clientOrderId);
    return id ? this.orders.get(id) : undefined;
  }
}
