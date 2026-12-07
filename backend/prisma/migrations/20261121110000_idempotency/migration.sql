CREATE TABLE "idempotency_record" (
  "id" UUID NOT NULL,
  "actor_id" UUID NOT NULL,
  "operation" VARCHAR(60) NOT NULL,
  "key" VARCHAR(120) NOT NULL,
  "request_hash" CHAR(64) NOT NULL,
  "result" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "idempotency_record_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "idempotency_record_key_unique" UNIQUE ("actor_id", "operation", "key")
);
CREATE INDEX "idempotency_record_created_at_idx" ON "idempotency_record"("created_at");
