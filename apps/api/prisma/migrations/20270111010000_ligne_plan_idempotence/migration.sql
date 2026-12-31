-- Clé d'idempotence des lignes de plan de passation.
-- Migration additive : les lignes existantes gardent une clé nulle.

-- AlterTable
ALTER TABLE "LignePlanPassation" ADD COLUMN     "cleIdempotence" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "LignePlanPassation_cleIdempotence_key" ON "LignePlanPassation"("cleIdempotence");

