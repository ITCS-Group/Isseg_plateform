-- Chantier B-03 : sections académiques et périmètre.
-- Migration sans perte : nouvelle table "SectionAcademique", vide (aucune
-- donnée réelle : l'arborescence département → section → filière n'est pas
-- validée) ; colonne "sectionId" facultative sur "Filiere", nulle pour toutes
-- les filières existantes, qui restent rattachées à leur seul département.

-- AlterTable
ALTER TABLE "Filiere" ADD COLUMN     "sectionId" TEXT;

-- CreateTable
CREATE TABLE "SectionAcademique" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "departementId" TEXT NOT NULL,
    "operationnelle" BOOLEAN NOT NULL DEFAULT true,
    "chefSectionId" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SectionAcademique_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SectionAcademique_code_key" ON "SectionAcademique"("code");

-- CreateIndex
CREATE INDEX "SectionAcademique_departementId_idx" ON "SectionAcademique"("departementId");

-- CreateIndex
CREATE INDEX "SectionAcademique_chefSectionId_idx" ON "SectionAcademique"("chefSectionId");

-- CreateIndex
CREATE INDEX "Filiere_sectionId_idx" ON "Filiere"("sectionId");

-- AddForeignKey
ALTER TABLE "SectionAcademique" ADD CONSTRAINT "SectionAcademique_departementId_fkey" FOREIGN KEY ("departementId") REFERENCES "Departement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SectionAcademique" ADD CONSTRAINT "SectionAcademique_chefSectionId_fkey" FOREIGN KEY ("chefSectionId") REFERENCES "Personnel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Filiere" ADD CONSTRAINT "Filiere_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "SectionAcademique"("id") ON DELETE SET NULL ON UPDATE CASCADE;
