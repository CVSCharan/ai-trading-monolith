-- Additive S2.1 Upgrade Migration (safe for existing pre-S2.1 databases)
-- Does not drop or alter any existing tables or rows.

CREATE TABLE IF NOT EXISTS "leader_leases" (
	"lock_key" varchar(64) PRIMARY KEY NOT NULL,
	"fencing_epoch" integer DEFAULT 1 NOT NULL,
	"leader_host_id" varchar(100) NOT NULL,
	"lease_expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "order_intents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" varchar(255) NOT NULL,
	"trading_account_id" varchar(64) NOT NULL,
	"execution_mode" varchar(10) NOT NULL,
	"broker" varchar(20) NOT NULL,
	"strategy_id" uuid,
	"idempotency_key" varchar(128) NOT NULL,
	"request_fingerprint" varchar(64) NOT NULL,
	"client_order_id" varchar(64) NOT NULL,
	"broker_order_id" varchar(128),
	"fencing_epoch" integer DEFAULT 1 NOT NULL,
	"lease_owner" varchar(64),
	"lease_expires_at" timestamp with time zone,
	"option_symbol" varchar(100) NOT NULL,
	"side" varchar(4) NOT NULL,
	"quantity" integer NOT NULL,
	"filled_quantity" integer DEFAULT 0 NOT NULL,
	"order_type" varchar(16) DEFAULT 'LIMIT' NOT NULL,
	"limit_price" numeric(12, 4),
	"product" varchar(16) DEFAULT 'MIS' NOT NULL,
	"state" varchar(24) DEFAULT 'CREATED' NOT NULL,
	"state_version" integer DEFAULT 1 NOT NULL,
	"last_error" text,
	"correlation_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_intents_qty_positive_chk" CHECK ("quantity" > 0),
	CONSTRAINT "order_intents_filled_bounds_chk" CHECK ("filled_quantity" >= 0 AND "filled_quantity" <= "quantity"),
	CONSTRAINT "order_intents_mode_chk" CHECK ("execution_mode" IN ('paper', 'live')),
	CONSTRAINT "order_intents_side_chk" CHECK ("side" IN ('BUY', 'SELL')),
	CONSTRAINT "order_intents_epoch_chk" CHECK ("fencing_epoch" >= 1)
);

CREATE TABLE IF NOT EXISTS "order_submission_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"intent_id" uuid NOT NULL,
	"attempt_number" integer NOT NULL,
	"fencing_epoch" integer NOT NULL,
	"worker_id" varchar(64) NOT NULL,
	"status" varchar(24) DEFAULT 'PENDING' NOT NULL,
	"broker_order_id" varchar(128),
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);

DO $$ BEGIN
  ALTER TABLE "order_intents" ADD CONSTRAINT "order_intents_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "order_intents" ADD CONSTRAINT "order_intents_strategy_id_strategies_id_fk" FOREIGN KEY ("strategy_id") REFERENCES "public"."strategies"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "order_submission_attempts" ADD CONSTRAINT "order_submission_attempts_intent_id_order_intents_id_fk" FOREIGN KEY ("intent_id") REFERENCES "public"."order_intents"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "order_intents_idempotency_idx" ON "order_intents" USING btree ("user_id","trading_account_id","execution_mode","idempotency_key");
CREATE UNIQUE INDEX IF NOT EXISTS "order_intents_client_order_id_idx" ON "order_intents" USING btree ("client_order_id");
CREATE INDEX IF NOT EXISTS "order_intents_broker_order_idx" ON "order_intents" USING btree ("broker","broker_order_id");
CREATE INDEX IF NOT EXISTS "order_intents_state_idx" ON "order_intents" USING btree ("state");
CREATE UNIQUE INDEX IF NOT EXISTS "order_attempts_intent_num_idx" ON "order_submission_attempts" USING btree ("intent_id","attempt_number");
