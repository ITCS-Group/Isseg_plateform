-- Registres du Secrétariat central (chantier C-01) : courrier arrivé, courrier
-- départ, actes de la Direction générale. Numéro attribué par la numérotation
-- contrôlée (B-06a), scans joints (B-04), corrections historisées, annulation
-- motivée sans suppression.

-- CreateEnum
CREATE TYPE "RegistreCourrier" AS ENUM ('ARRIVEE', 'DEPART', 'ACTE');

-- CreateEnum
CREATE TYPE "StatutCourrier" AS ENUM ('ENREGISTRE', 'ANNULE');

-- CreateTable
CREATE TABLE "Courrier" (
    "id" TEXT NOT NULL,
    "registre" "RegistreCourrier" NOT NULL,
    "registreNumerotationId" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "numero" TEXT NOT NULL,
    "rubrique" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "correspondant" TEXT,
    "numeroOrigine" TEXT,
    "dateCourrier" DATE,
    "observations" TEXT,
    "statut" "StatutCourrier" NOT NULL DEFAULT 'ENREGISTRE',
    "motifAnnulation" TEXT,
    "annuleLe" TIMESTAMP(3),
    "annuleParId" TEXT,
    "enregistreParId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Courrier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorrectionCourrier" (
    "id" TEXT NOT NULL,
    "courrierId" TEXT NOT NULL,
    "auteurId" TEXT NOT NULL,
    "motif" TEXT NOT NULL,
    "avant" JSONB NOT NULL,
    "apres" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorrectionCourrier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceCourrier" (
    "id" TEXT NOT NULL,
    "courrierId" TEXT NOT NULL,
    "fichierId" TEXT NOT NULL,
    "ajouteParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceCourrier_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Courrier_numero_key" ON "Courrier"("numero");

-- CreateIndex
CREATE INDEX "Courrier_registre_annee_sequence_idx" ON "Courrier"("registre", "annee", "sequence");

-- CreateIndex
CREATE INDEX "Courrier_registre_createdAt_idx" ON "Courrier"("registre", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Courrier_registreNumerotationId_annee_sequence_key" ON "Courrier"("registreNumerotationId", "annee", "sequence");

-- CreateIndex
CREATE INDEX "CorrectionCourrier_courrierId_createdAt_idx" ON "CorrectionCourrier"("courrierId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PieceCourrier_fichierId_key" ON "PieceCourrier"("fichierId");

-- CreateIndex
CREATE INDEX "PieceCourrier_courrierId_createdAt_idx" ON "PieceCourrier"("courrierId", "createdAt");

-- AddForeignKey
ALTER TABLE "Courrier" ADD CONSTRAINT "Courrier_registreNumerotationId_fkey" FOREIGN KEY ("registreNumerotationId") REFERENCES "RegistreNumerotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Courrier" ADD CONSTRAINT "Courrier_enregistreParId_fkey" FOREIGN KEY ("enregistreParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Courrier" ADD CONSTRAINT "Courrier_annuleParId_fkey" FOREIGN KEY ("annuleParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionCourrier" ADD CONSTRAINT "CorrectionCourrier_courrierId_fkey" FOREIGN KEY ("courrierId") REFERENCES "Courrier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionCourrier" ADD CONSTRAINT "CorrectionCourrier_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceCourrier" ADD CONSTRAINT "PieceCourrier_courrierId_fkey" FOREIGN KEY ("courrierId") REFERENCES "Courrier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceCourrier" ADD CONSTRAINT "PieceCourrier_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceCourrier" ADD CONSTRAINT "PieceCourrier_ajouteParId_fkey" FOREIGN KEY ("ajouteParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contraintes de cohérence (ajoutées à la main, ignorées par migrate diff).
-- Correspondant : expéditeur (arrivée) ou destinataire (départ), jamais pour un acte.
ALTER TABLE "Courrier" ADD CONSTRAINT "Courrier_correspondant_check"
  CHECK (("registre" = 'ACTE') = ("correspondant" IS NULL));
-- Numéro d'origine : courrier arrivé seulement.
ALTER TABLE "Courrier" ADD CONSTRAINT "Courrier_numeroOrigine_check"
  CHECK ("numeroOrigine" IS NULL OR "registre" = 'ARRIVEE');
-- Annulation : motif, date et auteur présents si et seulement si annulé.
ALTER TABLE "Courrier" ADD CONSTRAINT "Courrier_annulation_check"
  CHECK (
    ("statut" = 'ANNULE') = ("motifAnnulation" IS NOT NULL)
    AND ("statut" = 'ANNULE') = ("annuleLe" IS NOT NULL)
    AND ("statut" = 'ANNULE') = ("annuleParId" IS NOT NULL)
  );
ALTER TABLE "Courrier" ADD CONSTRAINT "Courrier_sequence_check" CHECK ("sequence" >= 1);
ALTER TABLE "Courrier" ADD CONSTRAINT "Courrier_version_check" CHECK ("version" >= 1);
