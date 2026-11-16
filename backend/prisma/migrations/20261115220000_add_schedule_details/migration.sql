ALTER TABLE "agendamento"
  ADD COLUMN "endereco_id" UUID,
  ADD COLUMN "data_coleta" DATE,
  ADD COLUMN "turno" VARCHAR(20),
  ADD COLUMN "observacoes" VARCHAR(1000);

ALTER TABLE "agendamento"
  ADD CONSTRAINT "agendamento_endereco_id_fkey"
  FOREIGN KEY ("endereco_id") REFERENCES "endereco"("id")
  ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "agendamento_turno_check"
  CHECK ("turno" IS NULL OR "turno" IN ('MANHA', 'TARDE'));

CREATE INDEX "agendamento_endereco_id_idx" ON "agendamento"("endereco_id");
