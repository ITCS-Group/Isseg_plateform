-- Liquidation et mandats (chantier F-04) : bon de liquidation numéroté
-- (B-06a, registre LIQUIDATIONS) établi depuis un engagement pris en charge
-- (F-02), mandat de paiement suivi par l'agence comptable, historique.

-- CreateEnum
CREATE TYPE "StatutMandat" AS ENUM ('EN_PREPARATION', 'PRET_A_PAYER', 'PAYE', 'ANNULE');

-- CreateEnum
CREATE TYPE "ActionMandat" AS ENUM ('CREATION', 'PRET_A_PAYER', 'PAIEMENT', 'ANNULATION');

-- CreateTable
CREATE TABLE "LiquidationDepense" (
    "id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "registreNumerotationId" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "engagementId" TEXT NOT NULL,
    "montant" DECIMAL(15,2) NOT NULL,
    "observations" TEXT,
    "createurId" TEXT NOT NULL,
    "cleIdempotence" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LiquidationDepense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MandatPaiement" (
    "id" TEXT NOT NULL,
    "liquidationId" TEXT NOT NULL,
    "statut" "StatutMandat" NOT NULL DEFAULT 'EN_PREPARATION',
    "referencePaiement" TEXT,
    "datePaiement" TIMESTAMP(3),
    "motifAnnulation" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MandatPaiement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HistoriqueMandat" (
    "id" TEXT NOT NULL,
    "mandatId" TEXT NOT NULL,
    "action" "ActionMandat" NOT NULL,
    "statutAvant" "StatutMandat",
    "statutApres" "StatutMandat" NOT NULL,
    "motif" TEXT,
    "details" JSONB,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistoriqueMandat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LiquidationDepense_numero_key" ON "LiquidationDepense"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "LiquidationDepense_cleIdempotence_key" ON "LiquidationDepense"("cleIdempotence");

-- CreateIndex
CREATE INDEX "LiquidationDepense_engagementId_createdAt_idx" ON "LiquidationDepense"("engagementId", "createdAt");

-- CreateIndex
CREATE INDEX "LiquidationDepense_createurId_createdAt_idx" ON "LiquidationDepense"("createurId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LiquidationDepense_registreNumerotationId_annee_sequence_key" ON "LiquidationDepense"("registreNumerotationId", "annee", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "MandatPaiement_liquidationId_key" ON "MandatPaiement"("liquidationId");

-- CreateIndex
CREATE INDEX "MandatPaiement_statut_updatedAt_idx" ON "MandatPaiement"("statut", "updatedAt");

-- CreateIndex
CREATE INDEX "HistoriqueMandat_mandatId_createdAt_idx" ON "HistoriqueMandat"("mandatId", "createdAt");

-- AddForeignKey
ALTER TABLE "LiquidationDepense" ADD CONSTRAINT "LiquidationDepense_registreNumerotationId_fkey" FOREIGN KEY ("registreNumerotationId") REFERENCES "RegistreNumerotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiquidationDepense" ADD CONSTRAINT "LiquidationDepense_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "EngagementDepense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LiquidationDepense" ADD CONSTRAINT "LiquidationDepense_createurId_fkey" FOREIGN KEY ("createurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MandatPaiement" ADD CONSTRAINT "MandatPaiement_liquidationId_fkey" FOREIGN KEY ("liquidationId") REFERENCES "LiquidationDepense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueMandat" ADD CONSTRAINT "HistoriqueMandat_mandatId_fkey" FOREIGN KEY ("mandatId") REFERENCES "MandatPaiement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueMandat" ADD CONSTRAINT "HistoriqueMandat_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contraintes de cohérence (ajoutées à la main, ignorées par migrate diff).
-- Le plafond « cumul des liquidations ≤ montant engagé » est vérifié par le
-- service, sous verrou de la ligne de l'engagement.
ALTER TABLE "LiquidationDepense" ADD CONSTRAINT "LiquidationDepense_montant_check" CHECK ("montant" > 0);
ALTER TABLE "MandatPaiement" ADD CONSTRAINT "MandatPaiement_version_check" CHECK ("version" >= 1);
-- Motif d'annulation présent si et seulement si le mandat est annulé.
ALTER TABLE "MandatPaiement" ADD CONSTRAINT "MandatPaiement_motifAnnulation_check"
  CHECK (("statut" = 'ANNULE') = ("motifAnnulation" IS NOT NULL));
-- Date de paiement présente si et seulement si le mandat est payé ; la
-- référence du règlement n'existe que sur un mandat payé.
ALTER TABLE "MandatPaiement" ADD CONSTRAINT "MandatPaiement_paiement_check"
  CHECK (
    ("statut" = 'PAYE') = ("datePaiement" IS NOT NULL)
    AND ("referencePaiement" IS NULL OR "statut" = 'PAYE')
  );
-- Annulation toujours motivée.
ALTER TABLE "HistoriqueMandat" ADD CONSTRAINT "HistoriqueMandat_motif_check"
  CHECK ("action" <> 'ANNULATION' OR "motif" IS NOT NULL);
