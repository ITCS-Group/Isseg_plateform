-- AlterTable
ALTER TABLE "Etudiant" ADD COLUMN     "ine" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Etudiant_ine_key" ON "Etudiant"("ine");
