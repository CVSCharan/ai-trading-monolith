import { createHash, randomUUID } from 'node:crypto';
import { and, eq, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import {
  leaderLeases,
  orderIntents,
  orderSubmissionAttempts,
  type LeaderLeaseRow,
  type OrderIntentRow,
  type OrderSubmissionAttemptRow,
} from '../../../api/src/db/schema';

export type ExecutionMode = 'paper' | 'live';
export type IntentBroker = 'paper' | 'groww' | 'upstox' | 'simulated';

export type OrderIntentState =
  | 'CREATED'
  | 'CLAIM_PENDING'
  | 'SUBMITTING'
  | 'ACCEPTED'
  | 'PARTIAL_FILL'
  | 'FILLED'
  | 'REJECTED'
  | 'AMBIGUOUS'
  | 'CANCEL_REQUESTED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'QUARANTINED';

export interface CreateOrderIntentInput {
  userId: string;
  tradingAccountId: string;
  executionMode: ExecutionMode;
  broker: IntentBroker;
  strategyId?: string | null;
  idempotencyKey: string;
  optionSymbol: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  orderType?: 'LIMIT' | 'MARKET';
  limitPrice?: string | null;
  product?: 'MIS' | 'NRML' | 'CNC';
  fencingEpoch: number;
  correlationId?: string;
}

export class IdempotencyConflictError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'IdempotencyConflictError';
  }
}

export class StaleFencingOrVersionError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'StaleFencingOrVersionError';
  }
}

/**
 * Computes a deterministic SHA-256 canonical request fingerprint.
 * Reusing an idempotencyKey with a different fingerprint is rejected (409).
 */
export function computeRequestFingerprint(input: CreateOrderIntentInput): string {
  const canonical = JSON.stringify({
    tradingAccountId: input.tradingAccountId.trim(),
    executionMode: input.executionMode,
    broker: input.broker,
    optionSymbol: input.optionSymbol.trim().toUpperCase(),
    side: input.side,
    quantity: input.quantity,
    orderType: input.orderType ?? 'LIMIT',
    limitPrice: input.limitPrice ?? null,
    product: input.product ?? 'MIS',
  });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function canExecuteDurableLive(env: Record<string, string | undefined> = process.env): boolean {
  return env['ENABLE_LIVE_TRADING'] === 'true' && env['USE_DURABLE_ORDER_INTENTS'] === 'true';
}

export class OrderIntentService {
  constructor(private readonly db: any) {}

  /**
   * Atomically acquires or renews the authoritative leader fencing lease in Postgres.
   * Taking over an expired lease from another host monotonically increments fencingEpoch.
   */
  async acquireOrRenewLeaderEpoch(params: {
    lockKey?: string;
    leaderHostId: string;
    leaseDurationMs?: number;
    now?: Date;
  }): Promise<LeaderLeaseRow> {
    const lockKey = (params.lockKey ?? 'trading-engine-leader').trim();
    const now = params.now ?? new Date();
    const leaseExpiresAt = new Date(now.getTime() + (params.leaseDurationMs ?? 30_000));

    const inserted = (await this.db
      .insert(leaderLeases)
      .values({
        lockKey,
        fencingEpoch: 1,
        leaderHostId: params.leaderHostId,
        leaseExpiresAt,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: leaderLeases.lockKey })
      .returning()) as LeaderLeaseRow[];

    if (inserted.length > 0) {
      return inserted[0]!;
    }

    const nowIso = now.toISOString();
    const updated = (await this.db
      .update(leaderLeases)
      .set({
        fencingEpoch: sql`CASE WHEN ${leaderLeases.leaderHostId} = ${params.leaderHostId} AND ${leaderLeases.leaseExpiresAt} >= ${nowIso}::timestamptz THEN ${leaderLeases.fencingEpoch} ELSE ${leaderLeases.fencingEpoch} + 1 END`,
        leaderHostId: params.leaderHostId,
        leaseExpiresAt,
        updatedAt: now,
      })
      .where(
        and(
          eq(leaderLeases.lockKey, lockKey),
          or(
            eq(leaderLeases.leaderHostId, params.leaderHostId),
            lt(leaderLeases.leaseExpiresAt, now),
          ),
        ),
      )
      .returning()) as LeaderLeaseRow[];

    if (updated.length === 0) {
      throw new StaleFencingOrVersionError(
        `Leader lease "${lockKey}" is actively held by another host`,
      );
    }

    return updated[0]!;
  }

  async assertAuthoritativeLeaderEpoch(params: {
    lockKey?: string;
    fencingEpoch: number;
    now?: Date;
    dbConn?: any;
  }): Promise<void> {
    const lockKey = (params.lockKey ?? 'trading-engine-leader').trim();
    const now = params.now ?? new Date();
    const conn = params.dbConn ?? this.db;
    const [lease] = (await conn
      .select()
      .from(leaderLeases)
      .where(eq(leaderLeases.lockKey, lockKey))
      .limit(1)) as LeaderLeaseRow[];

    if (!lease) {
      throw new StaleFencingOrVersionError(
        `No authoritative leader lease found for "${lockKey}"`,
      );
    }
    if (lease.leaseExpiresAt < now) {
      throw new StaleFencingOrVersionError(
        `Authoritative leader lease "${lockKey}" expired at ${lease.leaseExpiresAt.toISOString()}`,
      );
    }
    if (lease.fencingEpoch !== params.fencingEpoch) {
      throw new StaleFencingOrVersionError(
        `Stale fencingEpoch ${params.fencingEpoch} (authoritative epoch is ${lease.fencingEpoch})`,
      );
    }
  }

  async getIntentForAccount(params: {
    intentId: string;
    userId: string;
    tradingAccountId: string;
    executionMode?: ExecutionMode;
  }): Promise<OrderIntentRow | null> {
    const conditions = [
      eq(orderIntents.id, params.intentId),
      eq(orderIntents.userId, params.userId),
      eq(orderIntents.tradingAccountId, params.tradingAccountId.trim()),
    ];
    if (params.executionMode) {
      conditions.push(eq(orderIntents.executionMode, params.executionMode));
    }
    const [row] = (await this.db
      .select()
      .from(orderIntents)
      .where(and(...conditions))
      .limit(1)) as OrderIntentRow[];
    return row ?? null;
  }

  /**
   * Atomically creates a durable order intent before any external broker call.
   * Deduplicates identical idempotencyKey + fingerprint; throws 409 on payload mismatch.
   */
  async createOrGetIntent(
    input: CreateOrderIntentInput,
  ): Promise<{ intent: OrderIntentRow; created: boolean }> {
    if (!input.userId.trim() || !input.tradingAccountId.trim() || !input.idempotencyKey.trim()) {
      throw new Error('userId, tradingAccountId, and idempotencyKey are required');
    }
    if (!input.optionSymbol.trim() || !Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new Error('optionSymbol and positive integer quantity are required');
    }
    if (!Number.isInteger(input.fencingEpoch) || input.fencingEpoch < 1) {
      throw new Error('fencingEpoch must be >= 1');
    }
    const fingerprint = computeRequestFingerprint(input);
    const clientOrderId = `ord_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const correlationId = input.correlationId ?? randomUUID();

    const inserted = (await this.db
      .insert(orderIntents)
      .values({
        userId: input.userId,
        tradingAccountId: input.tradingAccountId.trim(),
        executionMode: input.executionMode,
        broker: input.broker,
        strategyId: input.strategyId ?? null,
        idempotencyKey: input.idempotencyKey.trim(),
        requestFingerprint: fingerprint,
        clientOrderId,
        fencingEpoch: input.fencingEpoch,
        optionSymbol: input.optionSymbol.trim().toUpperCase(),
        side: input.side,
        quantity: input.quantity,
        orderType: input.orderType ?? 'LIMIT',
        limitPrice: input.limitPrice ?? null,
        product: input.product ?? 'MIS',
        state: 'CREATED',
        stateVersion: 1,
        correlationId,
      })
      .onConflictDoNothing({
        target: [
          orderIntents.userId,
          orderIntents.tradingAccountId,
          orderIntents.executionMode,
          orderIntents.idempotencyKey,
        ],
      })
      .returning()) as OrderIntentRow[];

    if (inserted.length > 0) {
      return { intent: inserted[0]!, created: true };
    }

    const [existing] = (await this.db
      .select()
      .from(orderIntents)
      .where(
        and(
          eq(orderIntents.userId, input.userId),
          eq(orderIntents.tradingAccountId, input.tradingAccountId.trim()),
          eq(orderIntents.executionMode, input.executionMode),
          eq(orderIntents.idempotencyKey, input.idempotencyKey.trim()),
        ),
      )
      .limit(1)) as OrderIntentRow[];

    if (!existing) {
      throw new Error('Failed to persist or retrieve order intent');
    }

    if (existing.requestFingerprint !== fingerprint) {
      throw new IdempotencyConflictError(
        `Idempotency key "${input.idempotencyKey}" already used with a different order payload`,
      );
    }

    return { intent: existing, created: false };
  }

  /**
   * Atomically claims an intent for submission using lease ownership + optimistic stateVersion.
   */
  async claimIntentForSubmission(params: {
    intentId: string;
    workerId: string;
    fencingEpoch: number;
    leaseDurationMs?: number;
    now?: Date;
    leaderLockKey?: string;
    userId?: string;
    tradingAccountId?: string;
  }): Promise<OrderIntentRow | null> {
    const now = params.now ?? new Date();
    if (params.leaderLockKey) {
      await this.assertAuthoritativeLeaderEpoch({
        lockKey: params.leaderLockKey,
        fencingEpoch: params.fencingEpoch,
        now,
      });
    }
    const leaseExpiresAt = new Date(now.getTime() + (params.leaseDurationMs ?? 30_000));

    const whereConditions = [
      eq(orderIntents.id, params.intentId),
      inArray(orderIntents.state, ['CREATED', 'CLAIM_PENDING']),
      or(
        isNull(orderIntents.leaseExpiresAt),
        lt(orderIntents.leaseExpiresAt, now),
        eq(orderIntents.leaseOwner, params.workerId),
      ),
    ];
    if (params.userId) {
      whereConditions.push(eq(orderIntents.userId, params.userId));
    }
    if (params.tradingAccountId) {
      whereConditions.push(eq(orderIntents.tradingAccountId, params.tradingAccountId.trim()));
    }

    const updated = (await this.db
      .update(orderIntents)
      .set({
        state: 'CLAIM_PENDING',
        leaseOwner: params.workerId,
        leaseExpiresAt,
        fencingEpoch: params.fencingEpoch,
        stateVersion: sql`${orderIntents.stateVersion} + 1`,
        updatedAt: now,
      })
      .where(and(...whereConditions))
      .returning()) as OrderIntentRow[];

    return updated[0] ?? null;
  }

  /**
   * Persists a submission attempt and transitions the intent to SUBMITTING
   * inside a local transaction BEFORE any external broker HTTP call.
   */
  async beginSubmissionAttempt(params: {
    intentId: string;
    workerId: string;
    fencingEpoch: number;
    expectedStateVersion: number;
    leaderLockKey?: string;
    now?: Date;
  }): Promise<{ intent: OrderIntentRow; attempt: OrderSubmissionAttemptRow }> {
    return this.db.transaction(async (tx: any) => {
      if (params.leaderLockKey) {
        await this.assertAuthoritativeLeaderEpoch({
          lockKey: params.leaderLockKey,
          fencingEpoch: params.fencingEpoch,
          now: params.now,
          dbConn: tx,
        });
      }
      const updated = (await tx
        .update(orderIntents)
        .set({
          state: 'SUBMITTING',
          stateVersion: sql`${orderIntents.stateVersion} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(orderIntents.id, params.intentId),
            eq(orderIntents.stateVersion, params.expectedStateVersion),
            eq(orderIntents.fencingEpoch, params.fencingEpoch),
            eq(orderIntents.leaseOwner, params.workerId),
          ),
        )
        .returning()) as OrderIntentRow[];

      if (updated.length === 0) {
        throw new StaleFencingOrVersionError(
          `Stale worker, lease, or stateVersion for intent ${params.intentId}`,
        );
      }

      const existingAttempts = (await tx
        .select({ id: orderSubmissionAttempts.id })
        .from(orderSubmissionAttempts)
        .where(eq(orderSubmissionAttempts.intentId, params.intentId))) as Array<{ id: string }>;

      const [attempt] = (await tx
        .insert(orderSubmissionAttempts)
        .values({
          intentId: params.intentId,
          attemptNumber: existingAttempts.length + 1,
          fencingEpoch: params.fencingEpoch,
          workerId: params.workerId,
          status: 'PENDING',
        })
        .returning()) as OrderSubmissionAttemptRow[];

      return { intent: updated[0]!, attempt: attempt! };
    });
  }

  /**
   * Conditionally updates intent state with fencingEpoch + stateVersion check.
   */
  async updateIntentWithFencing(params: {
    intentId: string;
    expectedStateVersion: number;
    fencingEpoch: number;
    nextState: OrderIntentState;
    brokerOrderId?: string | null;
    filledQuantity?: number;
    lastError?: string | null;
    leaderLockKey?: string;
    userId?: string;
    tradingAccountId?: string;
    now?: Date;
  }): Promise<OrderIntentRow> {
    if (params.leaderLockKey) {
      await this.assertAuthoritativeLeaderEpoch({
        lockKey: params.leaderLockKey,
        fencingEpoch: params.fencingEpoch,
        now: params.now,
      });
    }
    const whereConditions = [
      eq(orderIntents.id, params.intentId),
      eq(orderIntents.stateVersion, params.expectedStateVersion),
      eq(orderIntents.fencingEpoch, params.fencingEpoch),
    ];
    if (params.userId) {
      whereConditions.push(eq(orderIntents.userId, params.userId));
    }
    if (params.tradingAccountId) {
      whereConditions.push(eq(orderIntents.tradingAccountId, params.tradingAccountId.trim()));
    }

    const updated = (await this.db
      .update(orderIntents)
      .set({
        state: params.nextState,
        ...(params.brokerOrderId !== undefined ? { brokerOrderId: params.brokerOrderId } : {}),
        ...(params.filledQuantity !== undefined ? { filledQuantity: params.filledQuantity } : {}),
        ...(params.lastError !== undefined ? { lastError: params.lastError } : {}),
        stateVersion: sql`${orderIntents.stateVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(and(...whereConditions))
      .returning()) as OrderIntentRow[];

    if (updated.length === 0) {
      throw new StaleFencingOrVersionError(
        `Rejected stale write on intent ${params.intentId} (expected version ${params.expectedStateVersion}, epoch ${params.fencingEpoch})`,
      );
    }
    return updated[0]!;
  }
}
