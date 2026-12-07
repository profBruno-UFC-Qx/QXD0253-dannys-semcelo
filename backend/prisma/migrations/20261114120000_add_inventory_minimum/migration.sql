ALTER TABLE "item"
ADD COLUMN "quantidade_minima" DECIMAL(12, 3);

ALTER TABLE "item"
ADD CONSTRAINT "item_quantidade_minima_nonnegative"
CHECK ("quantidade_minima" IS NULL OR "quantidade_minima" >= 0);
