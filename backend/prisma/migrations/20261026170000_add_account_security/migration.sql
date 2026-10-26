ALTER TABLE "usuario"
ADD COLUMN "versao_sessao" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "verificacao_email_pendente" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verificacao_email_pendente_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "verificacao_email_pendente_usuario_id_key"
ON "verificacao_email_pendente"("usuario_id");

CREATE UNIQUE INDEX "verificacao_email_pendente_token_hash_key"
ON "verificacao_email_pendente"("token_hash");

CREATE INDEX "verificacao_email_pendente_expira_em_idx"
ON "verificacao_email_pendente"("expira_em");

ALTER TABLE "verificacao_email_pendente"
ADD CONSTRAINT "verificacao_email_pendente_usuario_id_fkey"
FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
