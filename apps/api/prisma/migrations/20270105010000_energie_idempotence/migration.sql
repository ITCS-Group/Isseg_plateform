-- Clé d'idempotence des relevés de carburant et des coupures de courant.
-- Migration additive : les saisies existantes gardent une clé nulle.

-- AlterTable
ALTER TABLE "ReleveCarburant" ADD COLUMN     "cleIdempotence" TEXT;

-- AlterTable
ALTER TABLE "CoupureCourant" ADD COLUMN     "cleIdempotence" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ReleveCarburant_cleIdempotence_key" ON "ReleveCarburant"("cleIdempotence");

-- CreateIndex
CREATE UNIQUE INDEX "CoupureCourant_cleIdempotence_key" ON "CoupureCourant"("cleIdempotence");
