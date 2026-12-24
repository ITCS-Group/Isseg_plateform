-- Demandes de travaux (chantier MB-01) : signalement par le personnel,
-- constat du chargé des travaux, devis chiffré validé par la DAF (dispense
-- possible sous un seuil configuré), exécution, rapport, clôture sur facture et
-- reçu. Registre par local, pièces jointes (B-04), verrou optimiste (version).

-- CreateEnum
CREATE TYPE "CorpsMetierTravaux" AS ENUM ('PLOMBERIE', 'ELECTRICITE', 'MACONNERIE', 'AUTRE');

-- CreateEnum
CREATE TYPE "StatutDemandeTravaux" AS ENUM ('SIGNALEE', 'CONSTATEE', 'DEVIS_A_VALIDER', 'DEVIS_VALIDE', 'EN_EXECUTION', 'TERMINEE', 'CLOTUREE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "StatutDevisTravaux" AS ENUM ('A_VALIDER', 'VALIDE', 'REFUSE');

-- CreateEnum
CREATE TYPE "TypePieceTravaux" AS ENUM ('PHOTO', 'DEVIS', 'FACTURE', 'RECU', 'RAPPORT', 'AUTRE');

-- AlterEnum
ALTER TYPE "CategorieNotification" ADD VALUE 'TRAVAUX';

-- CreateTable
CREATE TABLE "DemandeTravaux" (
    "id" TEXT NOT NULL,
    "localId" TEXT,
    "emplacement" TEXT,
    "corpsMetier" "CorpsMetierTravaux" NOT NULL,
    "description" TEXT NOT NULL,
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "statut" "StatutDemandeTravaux" NOT NULL DEFAULT 'SIGNALEE',
    "signaleParId" TEXT NOT NULL,
    "signalantExterne" TEXT,
    "constat" TEXT,
    "constateLe" TIMESTAMP(3),
    "constateParId" TEXT,
    "ouvriers" TEXT[],
    "executionLe" TIMESTAMP(3),
    "rapport" TEXT,
    "termineLe" TIMESTAMP(3),
    "clotureLe" TIMESTAMP(3),
    "clotureParId" TEXT,
    "motifAnnulation" TEXT,
    "annuleLe" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DemandeTravaux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DevisTravaux" (
    "id" TEXT NOT NULL,
    "demandeId" TEXT NOT NULL,
    "rang" INTEGER NOT NULL,
    "statut" "StatutDevisTravaux" NOT NULL DEFAULT 'A_VALIDER',
    "montantTotal" DECIMAL(14,2) NOT NULL,
    "etabliParId" TEXT NOT NULL,
    "soumisLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dispenseSeuil" BOOLEAN NOT NULL DEFAULT false,
    "decideParId" TEXT,
    "decideLe" TIMESTAMP(3),
    "motifRefus" TEXT,

    CONSTRAINT "DevisTravaux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LigneDevisTravaux" (
    "id" TEXT NOT NULL,
    "devisId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "libelle" TEXT NOT NULL,
    "quantite" DECIMAL(12,2) NOT NULL,
    "prixUnitaire" DECIMAL(14,2) NOT NULL,
    "montant" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "LigneDevisTravaux_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceTravaux" (
    "id" TEXT NOT NULL,
    "demandeId" TEXT NOT NULL,
    "fichierId" TEXT NOT NULL,
    "type" "TypePieceTravaux" NOT NULL,
    "ajouteParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceTravaux_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DemandeTravaux_statut_createdAt_idx" ON "DemandeTravaux"("statut", "createdAt");

-- CreateIndex
CREATE INDEX "DemandeTravaux_localId_createdAt_idx" ON "DemandeTravaux"("localId", "createdAt");

-- CreateIndex
CREATE INDEX "DemandeTravaux_signaleParId_createdAt_idx" ON "DemandeTravaux"("signaleParId", "createdAt");

-- CreateIndex
CREATE INDEX "DevisTravaux_statut_soumisLe_idx" ON "DevisTravaux"("statut", "soumisLe");

-- CreateIndex
CREATE UNIQUE INDEX "DevisTravaux_demandeId_rang_key" ON "DevisTravaux"("demandeId", "rang");

-- CreateIndex
CREATE UNIQUE INDEX "LigneDevisTravaux_devisId_ordre_key" ON "LigneDevisTravaux"("devisId", "ordre");

-- CreateIndex
CREATE UNIQUE INDEX "PieceTravaux_fichierId_key" ON "PieceTravaux"("fichierId");

-- CreateIndex
CREATE INDEX "PieceTravaux_demandeId_type_idx" ON "PieceTravaux"("demandeId", "type");

-- AddForeignKey
ALTER TABLE "DemandeTravaux" ADD CONSTRAINT "DemandeTravaux_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeTravaux" ADD CONSTRAINT "DemandeTravaux_signaleParId_fkey" FOREIGN KEY ("signaleParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeTravaux" ADD CONSTRAINT "DemandeTravaux_constateParId_fkey" FOREIGN KEY ("constateParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeTravaux" ADD CONSTRAINT "DemandeTravaux_clotureParId_fkey" FOREIGN KEY ("clotureParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevisTravaux" ADD CONSTRAINT "DevisTravaux_demandeId_fkey" FOREIGN KEY ("demandeId") REFERENCES "DemandeTravaux"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevisTravaux" ADD CONSTRAINT "DevisTravaux_etabliParId_fkey" FOREIGN KEY ("etabliParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DevisTravaux" ADD CONSTRAINT "DevisTravaux_decideParId_fkey" FOREIGN KEY ("decideParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneDevisTravaux" ADD CONSTRAINT "LigneDevisTravaux_devisId_fkey" FOREIGN KEY ("devisId") REFERENCES "DevisTravaux"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceTravaux" ADD CONSTRAINT "PieceTravaux_demandeId_fkey" FOREIGN KEY ("demandeId") REFERENCES "DemandeTravaux"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceTravaux" ADD CONSTRAINT "PieceTravaux_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceTravaux" ADD CONSTRAINT "PieceTravaux_ajouteParId_fkey" FOREIGN KEY ("ajouteParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes métier (posées à la main, Prisma ne les exprime pas).
-- Une demande désigne un local ou, à défaut, un emplacement libre.
ALTER TABLE "DemandeTravaux" ADD CONSTRAINT "DemandeTravaux_lieu_check"
  CHECK ("localId" IS NOT NULL OR ("emplacement" IS NOT NULL AND btrim("emplacement") <> ''));
ALTER TABLE "DemandeTravaux" ADD CONSTRAINT "DemandeTravaux_version_check" CHECK ("version" >= 1);
-- L'annulation est toujours motivée.
ALTER TABLE "DemandeTravaux" ADD CONSTRAINT "DemandeTravaux_annulation_check"
  CHECK (("statut" = 'ANNULEE') = ("motifAnnulation" IS NOT NULL AND "annuleLe" IS NOT NULL));

ALTER TABLE "DevisTravaux" ADD CONSTRAINT "DevisTravaux_rang_check" CHECK ("rang" >= 1);
ALTER TABLE "DevisTravaux" ADD CONSTRAINT "DevisTravaux_montant_check" CHECK ("montantTotal" >= 0);
-- Un refus est toujours motivé ; un devis non refusé n'a pas de motif.
ALTER TABLE "DevisTravaux" ADD CONSTRAINT "DevisTravaux_refus_check"
  CHECK (("statut" = 'REFUSE') = ("motifRefus" IS NOT NULL));

ALTER TABLE "LigneDevisTravaux" ADD CONSTRAINT "LigneDevisTravaux_ordre_check" CHECK ("ordre" >= 1);
ALTER TABLE "LigneDevisTravaux" ADD CONSTRAINT "LigneDevisTravaux_montants_check"
  CHECK ("quantite" > 0 AND "prixUnitaire" >= 0 AND "montant" >= 0);
