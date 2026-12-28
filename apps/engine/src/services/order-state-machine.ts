import type { OrderIntentState } from './order-intent-service';

export type OrderLifecycleEvent =
  | { type: 'CLAIM' }
  | { type: 'BEGIN_SUBMIT' }
  | { type: 'BROKER_ACCEPTED'; brokerOrderId: string }
  | { type: 'BROKER_PARTIAL_FILL'; filledQuantity: number; brokerFillId: string }
  | { type: 'BROKER_FILLED'; filledQuantity: number; brokerFillId: string }
  | { type: 'BROKER_REJECTED'; reason: string }
  | { type: 'SUBMISSION_AMBIGUOUS'; reason: string }
  | { type: 'CANCEL_REQUESTED' }
  | { type: 'BROKER_CANCELLED' }
  | { type: 'BROKER_EXPIRED' }
  | { type: 'QUARANTINE'; reason: string };

export class InvalidOrderTransitionError extends Error {
  constructor(from: OrderIntentState, eventType: string) {
    super(`Invalid order transition: ${from} cannot handle ${eventType}`);
    this.name = 'InvalidOrderTransitionError';
  }
}

export const TERMINAL_ORDER_STATES = new Set<OrderIntentState>([
  'FILLED',
  'REJECTED',
  'CANCELLED',
  'EXPIRED',
  'QUARANTINED',
]);

const ALLOWED_TRANSITIONS: Record<OrderIntentState, ReadonlySet<OrderIntentState>> = {
  CREATED: new Set(['CLAIM_PENDING', 'QUARANTINED']),
  CLAIM_PENDING: new Set(['SUBMITTING', 'CLAIM_PENDING', 'QUARANTINED']),
  SUBMITTING: new Set(['ACCEPTED', 'PARTIAL_FILL', 'FILLED', 'REJECTED', 'AMBIGUOUS', 'QUARANTINED']),
  ACCEPTED: new Set(['PARTIAL_FILL', 'FILLED', 'CANCEL_REQUESTED', 'CANCELLED', 'EXPIRED', 'QUARANTINED']),
  PARTIAL_FILL: new Set(['PARTIAL_FILL', 'FILLED', 'CANCEL_REQUESTED', 'CANCELLED', 'EXPIRED', 'QUARANTINED']),
  AMBIGUOUS: new Set(['ACCEPTED', 'PARTIAL_FILL', 'FILLED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'QUARANTINED']),
  CANCEL_REQUESTED: new Set(['CANCELLED', 'PARTIAL_FILL', 'FILLED', 'EXPIRED', 'QUARANTINED']),
  FILLED: new Set([]),
  REJECTED: new Set([]),
  CANCELLED: new Set(['FILLED', 'QUARANTINED']), // Late authoritative fill must not be silently dropped
  EXPIRED: new Set(['FILLED', 'QUARANTINED']),
  QUARANTINED: new Set(['ACCEPTED', 'PARTIAL_FILL', 'FILLED', 'REJECTED', 'CANCELLED']), // Operator/reconciliation resolution
};

export interface TransitionResult {
  nextState: OrderIntentState;
  nextFilledQuantity: number;
  ignoredDuplicateOrOutOfOrder: boolean;
  lateFillDetected: boolean;
}

export function applyOrderLifecycleEvent(params: {
  currentState: OrderIntentState;
  currentFilledQuantity: number;
  targetQuantity: number;
  event: OrderLifecycleEvent;
}): TransitionResult {
  const { currentState, currentFilledQuantity, targetQuantity, event } = params;

  const assertAllowed = (target: OrderIntentState) => {
    if (!ALLOWED_TRANSITIONS[currentState].has(target)) {
      throw new InvalidOrderTransitionError(currentState, event.type);
    }
  };

  switch (event.type) {
    case 'CLAIM':
      assertAllowed('CLAIM_PENDING');
      return { nextState: 'CLAIM_PENDING', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };

    case 'BEGIN_SUBMIT':
      assertAllowed('SUBMITTING');
      return { nextState: 'SUBMITTING', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };

    case 'BROKER_ACCEPTED':
      if (currentState === 'FILLED' || currentState === 'PARTIAL_FILL' || currentState === 'ACCEPTED') {
        // Out-of-order / duplicate acceptance after fill or already accepted
        return { nextState: currentState, nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      assertAllowed('ACCEPTED');
      return { nextState: 'ACCEPTED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };

    case 'BROKER_PARTIAL_FILL': {
      if (currentState === 'FILLED') {
        return { nextState: 'FILLED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      if (event.filledQuantity <= currentFilledQuantity) {
        return { nextState: currentState, nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      const clamped = Math.min(event.filledQuantity, targetQuantity);
      const nextState: OrderIntentState = clamped >= targetQuantity ? 'FILLED' : 'PARTIAL_FILL';
      assertAllowed(nextState);
      return { nextState, nextFilledQuantity: clamped, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };
    }

    case 'BROKER_FILLED': {
      if (currentState === 'FILLED') {
        return { nextState: 'FILLED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      const lateFill = currentState === 'CANCELLED' || currentState === 'EXPIRED';
      assertAllowed('FILLED');
      return {
        nextState: 'FILLED',
        nextFilledQuantity: Math.max(currentFilledQuantity, Math.min(event.filledQuantity, targetQuantity)),
        ignoredDuplicateOrOutOfOrder: false,
        lateFillDetected: lateFill,
      };
    }

    case 'BROKER_REJECTED':
      if (currentState === 'REJECTED') {
        return { nextState: 'REJECTED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      assertAllowed('REJECTED');
      return { nextState: 'REJECTED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };

    case 'SUBMISSION_AMBIGUOUS':
      assertAllowed('AMBIGUOUS');
      return { nextState: 'AMBIGUOUS', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };

    case 'CANCEL_REQUESTED':
      if (currentState === 'CANCELLED' || currentState === 'CANCEL_REQUESTED') {
        return { nextState: currentState, nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      assertAllowed('CANCEL_REQUESTED');
      return { nextState: 'CANCEL_REQUESTED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };

    case 'BROKER_CANCELLED':
      if (currentState === 'FILLED') {
        return { nextState: 'FILLED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      if (currentState === 'CANCELLED') {
        return { nextState: 'CANCELLED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      assertAllowed('CANCELLED');
      return { nextState: 'CANCELLED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };

    case 'BROKER_EXPIRED':
      if (currentState === 'EXPIRED' || currentState === 'FILLED') {
        return { nextState: currentState, nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      assertAllowed('EXPIRED');
      return { nextState: 'EXPIRED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };

    case 'QUARANTINE':
      if (currentState === 'QUARANTINED') {
        return { nextState: 'QUARANTINED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: true, lateFillDetected: false };
      }
      assertAllowed('QUARANTINED');
      return { nextState: 'QUARANTINED', nextFilledQuantity: currentFilledQuantity, ignoredDuplicateOrOutOfOrder: false, lateFillDetected: false };
  }
}
