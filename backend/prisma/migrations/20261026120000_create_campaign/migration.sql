CREATE TABLE "campanha" (
    "id" UUID NOT NULL,
    "administrador_id" UUID NOT NULL,
    "titulo" VARCHAR(255) NOT NULL,
    "descricao" TEXT NOT NULL,
    "foto_url" VARCHAR(2048),
    "inicio_em" DATE NOT NULL,
    "encerra_em" DATE,
    "status" VARCHAR(20) NOT NULL DEFAULT 'RASCUNHO',
    "motivo_encerramento" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campanha_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "campanha_status_check" CHECK ("status" IN ('RASCUNHO', 'ATIVA', 'ENCERRADA')),
    CONSTRAINT "campanha_periodo_check" CHECK ("encerra_em" IS NULL OR "encerra_em" >= "inicio_em")
);

CREATE INDEX "campanha_status_inicio_em_encerra_em_idx" ON "campanha"("status", "inicio_em", "encerra_em");
CREATE INDEX "campanha_administrador_id_idx" ON "campanha"("administrador_id");

ALTER TABLE "campanha"
ADD CONSTRAINT "campanha_administrador_id_fkey"
FOREIGN KEY ("administrador_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
