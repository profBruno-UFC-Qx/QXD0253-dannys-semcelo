CREATE TABLE "categoria" (
    "id" UUID NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    CONSTRAINT "categoria_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "categoria_nome_key" ON "categoria"("nome");

CREATE TABLE "item" (
    "id" UUID NOT NULL,
    "categoria_id" UUID NOT NULL,
    "nome" VARCHAR(150) NOT NULL,
    "unidade_medida" VARCHAR(40) NOT NULL,
    "aceito" BOOLEAN NOT NULL DEFAULT true,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "item_nome_check" CHECK (length(btrim("nome")) > 0),
    CONSTRAINT "item_unidade_medida_check" CHECK (length(btrim("unidade_medida")) > 0)
);

CREATE INDEX "item_categoria_id_idx" ON "item"("categoria_id");
CREATE INDEX "item_ativo_nome_idx" ON "item"("ativo", "nome");

ALTER TABLE "item"
ADD CONSTRAINT "item_categoria_id_fkey"
FOREIGN KEY ("categoria_id") REFERENCES "categoria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "campanha_item" (
    "id" UUID NOT NULL,
    "campanha_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantidade_meta" DECIMAL(12,3) NOT NULL,
    CONSTRAINT "campanha_item_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "campanha_item_quantidade_meta_check" CHECK ("quantidade_meta" > 0)
);

CREATE UNIQUE INDEX "campanha_item_campanha_id_item_id_key" ON "campanha_item"("campanha_id", "item_id");
CREATE INDEX "campanha_item_item_id_idx" ON "campanha_item"("item_id");

ALTER TABLE "campanha_item"
ADD CONSTRAINT "campanha_item_campanha_id_fkey"
FOREIGN KEY ("campanha_id") REFERENCES "campanha"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "campanha_item"
ADD CONSTRAINT "campanha_item_item_id_fkey"
FOREIGN KEY ("item_id") REFERENCES "item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
