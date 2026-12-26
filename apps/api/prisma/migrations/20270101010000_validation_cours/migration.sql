-- Création et validation des cours. Aucune donnée modifiée : colonnes ajoutées
-- et contrainte de présence assouplie.

-- AlterTable
ALTER TABLE "CoursScenarise" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "ValidationCours" ADD COLUMN     "decideurId" TEXT,
ALTER COLUMN "responsableId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "CoursScenarise_enseignantId_idx" ON "CoursScenarise"("enseignantId");

-- CreateIndex
CREATE INDEX "ValidationCours_coursId_dateValidation_idx" ON "ValidationCours"("coursId", "dateValidation");

-- AddForeignKey
ALTER TABLE "ValidationCours" ADD CONSTRAINT "ValidationCours_decideurId_fkey" FOREIGN KEY ("decideurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Une décision a toujours un auteur (compte, ou responsable pour les lignes
-- antérieures). Vrai de toute ligne existante, "responsableId" y étant obligatoire.
ALTER TABLE "ValidationCours" ADD CONSTRAINT "ValidationCours_auteur_check"
  CHECK ("decideurId" IS NOT NULL OR "responsableId" IS NOT NULL);
