CREATE TABLE "email_outbox" (
  "id" UUID NOT NULL,
  "kind" VARCHAR(40) NOT NULL,
  "payload" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "available_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sent_at" TIMESTAMP(3),
  "failed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "email_outbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "email_outbox_attempts_check" CHECK ("attempts" >= 0)
);
CREATE INDEX "email_outbox_pending_idx" ON "email_outbox"("sent_at", "failed_at", "available_at");
