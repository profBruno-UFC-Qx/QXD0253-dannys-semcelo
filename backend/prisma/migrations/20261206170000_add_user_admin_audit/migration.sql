CREATE TABLE "auditoria_usuario" (
    "id" UUID NOT NULL,
    "administrador_id" UUID NOT NULL,
    "usuario_alvo_id" UUID NOT NULL,
    "acao" VARCHAR(40) NOT NULL,
    "motivo" VARCHAR(500),
    "detalhes" JSONB NOT NULL,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auditoria_usuario_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "auditoria_usuario_acao_check" CHECK (
        "acao" IN (
            'CONVITE_CRIADO',
            'PAPEL_ALTERADO',
            'CONTA_DESATIVADA',
            'CONTA_REATIVADA',
            'SESSOES_REVOGADAS',
            'REDEFINICAO_ENVIADA',
            'DADOS_ATUALIZADOS'
        )
    )
);

CREATE INDEX "auditoria_usuario_usuario_alvo_id_criado_em_idx" ON "auditoria_usuario"("usuario_alvo_id", "criado_em");
CREATE INDEX "auditoria_usuario_administrador_id_criado_em_idx" ON "auditoria_usuario"("administrador_id", "criado_em");
CREATE INDEX "auditoria_usuario_acao_criado_em_idx" ON "auditoria_usuario"("acao", "criado_em");
CREATE INDEX "usuario_papel_desativado_em_idx" ON "usuario"("papel", "desativado_em");
CREATE INDEX "usuario_criado_em_idx" ON "usuario"("criado_em");

ALTER TABLE "auditoria_usuario"
ADD CONSTRAINT "auditoria_usuario_administrador_id_fkey"
FOREIGN KEY ("administrador_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "auditoria_usuario"
ADD CONSTRAINT "auditoria_usuario_usuario_alvo_id_fkey"
FOREIGN KEY ("usuario_alvo_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
