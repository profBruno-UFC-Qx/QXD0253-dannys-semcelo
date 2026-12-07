ALTER TABLE "item"
ADD COLUMN "quantidade_atual" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD CONSTRAINT "item_quantidade_atual_nonnegative" CHECK ("quantidade_atual" >= 0);

CREATE TABLE "movimentacao_estoque" (
  "id" UUID NOT NULL,
  "item_id" UUID NOT NULL,
  "responsavel_id" UUID NOT NULL,
  "tipo" VARCHAR(10) NOT NULL,
  "quantidade" DECIMAL(12,3) NOT NULL,
  "ocorrida_em" TIMESTAMP(3) NOT NULL,
  "observacao" VARCHAR(1000),
  "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "movimentacao_estoque_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "movimentacao_estoque_tipo_check" CHECK ("tipo" IN ('ENTRADA', 'SAIDA')),
  CONSTRAINT "movimentacao_estoque_quantidade_positive" CHECK ("quantidade" > 0),
  CONSTRAINT "movimentacao_estoque_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "movimentacao_estoque_responsavel_id_fkey" FOREIGN KEY ("responsavel_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "movimentacao_estoque_item_id_ocorrida_em_idx" ON "movimentacao_estoque"("item_id", "ocorrida_em");
CREATE INDEX "movimentacao_estoque_responsavel_id_criada_em_idx" ON "movimentacao_estoque"("responsavel_id", "criada_em");
