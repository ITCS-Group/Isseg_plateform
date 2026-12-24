-- Installation des étudiants en section et écarts d'effectifs (chantier S-04) :
-- fiche d'installation établie par le chef de section pour une inscription,
-- annulation motivée sans suppression.

-- CreateEnum
CREATE TYPE "StatutInstallation" AS ENUM ('INSTALLE', 'ANNULEE');

-- CreateTable
CREATE TABLE "InstallationEtudiant" (
    "id" TEXT NOT NULL,
    "inscriptionId" TEXT NOT NULL,
    "dateInstallation" DATE NOT NULL,
    "observations" TEXT,
    "statut" "StatutInstallation" NOT NULL DEFAULT 'INSTALLE',
    "etablieParId" TEXT NOT NULL,
    "motifAnnulation" TEXT,
    "annuleeLe" TIMESTAMP(3),
    "annuleeParId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstallationEtudiant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InstallationEtudiant_inscriptionId_key" ON "InstallationEtudiant"("inscriptionId");

-- CreateIndex
CREATE INDEX "InstallationEtudiant_statut_idx" ON "InstallationEtudiant"("statut");

-- AddForeignKey
ALTER TABLE "InstallationEtudiant" ADD CONSTRAINT "InstallationEtudiant_inscriptionId_fkey" FOREIGN KEY ("inscriptionId") REFERENCES "Inscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstallationEtudiant" ADD CONSTRAINT "InstallationEtudiant_etablieParId_fkey" FOREIGN KEY ("etablieParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InstallationEtudiant" ADD CONSTRAINT "InstallationEtudiant_annuleeParId_fkey" FOREIGN KEY ("annuleeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes de cohérence (ajoutées à la main, ignorées par migrate diff).
-- Annulation : motif, date et auteur présents si et seulement si annulée.
ALTER TABLE "InstallationEtudiant" ADD CONSTRAINT "InstallationEtudiant_annulation_check"
  CHECK (
    ("statut" = 'ANNULEE') = ("motifAnnulation" IS NOT NULL)
    AND ("statut" = 'ANNULEE') = ("annuleeLe" IS NOT NULL)
    AND ("statut" = 'ANNULEE') = ("annuleeParId" IS NOT NULL)
  );
ALTER TABLE "InstallationEtudiant" ADD CONSTRAINT "InstallationEtudiant_version_check" CHECK ("version" >= 1);
