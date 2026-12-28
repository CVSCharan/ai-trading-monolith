import { describe, expect, it } from 'bun:test';
import {
  InvalidOrderTransitionError,
  applyOrderLifecycleEvent,
} from '../src/services/order-state-machine';
import { validateInstrumentTickAndLot } from '../src/services/durable-execution-coordinator';

describe('S2.2 Typed Order State Machine & Precision Validation', () => {
  it('handles immediate fill, partial fills, and rejects invalid transitions', () => {
    const p1 = applyOrderLifecycleEvent({
      currentState: 'ACCEPTED',
      currentFilledQuantity: 0,
      targetQuantity: 150,
      event: { type: 'BROKER_PARTIAL_FILL', filledQuantity: 75, brokerFillId: 'F1' },
    });
    expect(p1.nextState).toBe('PARTIAL_FILL');
    expect(p1.nextFilledQuantity).toBe(75);

    const p2 = applyOrderLifecycleEvent({
      currentState: p1.nextState,
      currentFilledQuantity: p1.nextFilledQuantity,
      targetQuantity: 150,
      event: { type: 'BROKER_PARTIAL_FILL', filledQuantity: 150, brokerFillId: 'F2' },
    });
    expect(p2.nextState).toBe('FILLED');
    expect(p2.nextFilledQuantity).toBe(150);

    expect(() =>
      applyOrderLifecycleEvent({
        currentState: 'CREATED',
        currentFilledQuantity: 0,
        targetQuantity: 75,
        event: { type: 'BROKER_ACCEPTED', brokerOrderId: 'O1' },
      }),
    ).toThrow(InvalidOrderTransitionError);
  });

  it('ignores duplicate and out-of-order stale events without regressing filledQuantity', () => {
    const dupAccept = applyOrderLifecycleEvent({
      currentState: 'FILLED',
      currentFilledQuantity: 75,
      targetQuantity: 75,
      event: { type: 'BROKER_ACCEPTED', brokerOrderId: 'O1' },
    });
    expect(dupAccept.ignoredDuplicateOrOutOfOrder).toBe(true);
    expect(dupAccept.nextState).toBe('FILLED');

    const stalePartial = applyOrderLifecycleEvent({
      currentState: 'PARTIAL_FILL',
      currentFilledQuantity: 75,
      targetQuantity: 150,
      event: { type: 'BROKER_PARTIAL_FILL', filledQuantity: 50, brokerFillId: 'F0' },
    });
    expect(stalePartial.ignoredDuplicateOrOutOfOrder).toBe(true);
    expect(stalePartial.nextFilledQuantity).toBe(75);
  });

  it('preserves late authoritative fills even after CANCELLED or EXPIRED', () => {
    const lateFill = applyOrderLifecycleEvent({
      currentState: 'CANCELLED',
      currentFilledQuantity: 0,
      targetQuantity: 75,
      event: { type: 'BROKER_FILLED', filledQuantity: 75, brokerFillId: 'F-LATE' },
    });
    expect(lateFill.nextState).toBe('FILLED');
    expect(lateFill.nextFilledQuantity).toBe(75);
    expect(lateFill.lateFillDetected).toBe(true);
  });

  it('validates instrument-specific tick sizes and lot sizes using decimal.js', () => {
    expect(
      validateInstrumentTickAndLot({ quantity: 75, lotSize: 75, limitPrice: '150.05', tickSize: '0.05' }).valid,
    ).toBe(true);
    expect(
      validateInstrumentTickAndLot({ quantity: 75, lotSize: 75, limitPrice: '150.03', tickSize: '0.05' }).valid,
    ).toBe(false);
    // Instrument with 0.01 tick size (e.g. equity / custom contract)
    expect(
      validateInstrumentTickAndLot({ quantity: 10, lotSize: 1, limitPrice: '150.03', tickSize: '0.01' }).valid,
    ).toBe(true);
    expect(
      validateInstrumentTickAndLot({ quantity: 50, lotSize: 75, limitPrice: '150.05', tickSize: '0.05' }).valid,
    ).toBe(false);
  });
});
