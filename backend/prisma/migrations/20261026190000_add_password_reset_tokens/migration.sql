CREATE TABLE "redefinicao_senha_pendente" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "versao_sessao" INTEGER NOT NULL,
    "expira_em" TIMESTAMP(3) NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "redefinicao_senha_pendente_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "redefinicao_senha_pendente_usuario_id_key"
ON "redefinicao_senha_pendente"("usuario_id");

CREATE UNIQUE INDEX "redefinicao_senha_pendente_token_hash_key"
ON "redefinicao_senha_pendente"("token_hash");

CREATE INDEX "redefinicao_senha_pendente_expira_em_idx"
ON "redefinicao_senha_pendente"("expira_em");

ALTER TABLE "redefinicao_senha_pendente"
ADD CONSTRAINT "redefinicao_senha_pendente_usuario_id_fkey"
FOREIGN KEY ("usuario_id") REFERENCES "usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
