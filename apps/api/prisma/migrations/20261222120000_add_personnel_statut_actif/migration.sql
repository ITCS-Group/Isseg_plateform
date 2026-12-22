-- Chantier B-02 : référentiel du personnel.
-- Migration sans perte : les fiches existantes reçoivent le statut
-- FONCTIONNAIRE (hypothèse de première version, à revoir fiche par fiche par
-- les ressources humaines) et restent actives ; le salaire devient facultatif
-- (aucune valeur existante n'est modifiée).

-- CreateEnum
CREATE TYPE "StatutEmploi" AS ENUM ('FONCTIONNAIRE', 'CONTRACTUEL', 'VACATAIRE');

-- AlterTable
ALTER TABLE "Personnel" ADD COLUMN     "actif" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "statutEmploi" "StatutEmploi" NOT NULL DEFAULT 'FONCTIONNAIRE',
ALTER COLUMN "salaire" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "Personnel_departementId_idx" ON "Personnel"("departementId");

-- CreateIndex
CREATE INDEX "Personnel_statutEmploi_idx" ON "Personnel"("statutEmploi");
