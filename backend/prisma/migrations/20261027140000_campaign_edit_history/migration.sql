ALTER TABLE "campanha"
ADD COLUMN "versao" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "doacao" (
    "id" UUID NOT NULL,
    "doador_id" UUID NOT NULL,
    "campanha_id" UUID,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
    "criada_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "efetivada_em" TIMESTAMP(3),
    CONSTRAINT "doacao_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "doacao_campanha_id_status_idx" ON "doacao"("campanha_id", "status");

ALTER TABLE "doacao"
ADD CONSTRAINT "doacao_doador_id_fkey"
FOREIGN KEY ("doador_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "doacao"
ADD CONSTRAINT "doacao_campanha_id_fkey"
FOREIGN KEY ("campanha_id") REFERENCES "campanha"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "doacao_item" (
    "id" UUID NOT NULL,
    "doacao_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantidade_prevista" DECIMAL(12,3) NOT NULL,
    "quantidade_recebida" DECIMAL(12,3) NOT NULL DEFAULT 0,
    CONSTRAINT "doacao_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "doacao_item_quantidade_prevista_check" CHECK ("quantidade_prevista" > 0),
    CONSTRAINT "doacao_item_quantidade_recebida_check" CHECK ("quantidade_recebida" >= 0)
);

CREATE UNIQUE INDEX "doacao_item_doacao_id_item_id_key" ON "doacao_item"("doacao_id", "item_id");
CREATE INDEX "doacao_item_item_id_idx" ON "doacao_item"("item_id");

ALTER TABLE "doacao_item"
ADD CONSTRAINT "doacao_item_doacao_id_fkey"
FOREIGN KEY ("doacao_id") REFERENCES "doacao"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "doacao_item"
ADD CONSTRAINT "doacao_item_item_id_fkey"
FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "agendamento" (
    "id" UUID NOT NULL,
    "doacao_id" UUID NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PENDENTE',
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "agendamento_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "agendamento_doacao_id_key" ON "agendamento"("doacao_id");

ALTER TABLE "agendamento"
ADD CONSTRAINT "agendamento_doacao_id_fkey"
FOREIGN KEY ("doacao_id") REFERENCES "doacao"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "auditoria_campanha" (
    "id" UUID NOT NULL,
    "administrador_id" UUID NOT NULL,
    "campanha_id_snapshot" UUID NOT NULL,
    "acao" VARCHAR(20) NOT NULL,
    "resultado" VARCHAR(20) NOT NULL,
    "detalhes" JSONB NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auditoria_campanha_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "auditoria_campanha_acao_check" CHECK ("acao" IN ('EDICAO', 'EXCLUSAO')),
    CONSTRAINT "auditoria_campanha_resultado_check" CHECK ("resultado" IN ('SUCESSO'))
);

CREATE INDEX "auditoria_campanha_campanha_id_snapshot_criado_em_idx" ON "auditoria_campanha"("campanha_id_snapshot", "criado_em");

ALTER TABLE "auditoria_campanha"
ADD CONSTRAINT "auditoria_campanha_administrador_id_fkey"
FOREIGN KEY ("administrador_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
