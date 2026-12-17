-- GAP-05 parity: per-trade long option premium stop-loss exit reason.
-- Postgres 12+ allows ADD VALUE inside a transaction only when the new value
-- is not used in the same transaction, so this runs as its own statement.
ALTER TYPE "exit_reason" ADD VALUE IF NOT EXISTS 'STOP_LOSS_LONG';
