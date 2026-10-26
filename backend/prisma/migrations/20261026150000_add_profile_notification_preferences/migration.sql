ALTER TABLE "usuario"
ADD COLUMN "preferencias_notificacao" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
