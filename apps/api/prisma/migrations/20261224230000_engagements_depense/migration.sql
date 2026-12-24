-- Engagement de dépense (chantier F-02) : chaîne DAF → contrôle financier →
-- Direction → agence comptable, historique de chaque action, pièces
-- justificatives (B-04), numéro contrôlé à la première transmission (B-06a).

-- CreateEnum
CREATE TYPE "StatutEngagement" AS ENUM ('BROUILLON', 'SOUMIS_CONTROLE', 'VISE', 'SIGNE', 'PRIS_EN_CHARGE', 'REJETE', 'ANNULE');

-- CreateEnum
CREATE TYPE "ActionEngagement" AS ENUM ('CREATION', 'MODIFICATION', 'TRANSMISSION', 'VISA', 'SIGNATURE', 'PRISE_EN_CHARGE', 'REJET', 'ANNULATION');

-- CreateTable
CREATE TABLE "EngagementDepense" (
    "id" TEXT NOT NULL,
    "numero" TEXT,
    "registreNumerotationId" TEXT,
    "annee" INTEGER,
    "sequence" INTEGER,
    "objet" TEXT NOT NULL,
    "beneficiaire" TEXT NOT NULL,
    "montant" DECIMAL(15,2) NOT NULL,
    "imputationBudgetaire" TEXT,
    "observations" TEXT,
    "statut" "StatutEngagement" NOT NULL DEFAULT 'BROUILLON',
    "motifRejet" TEXT,
    "createurId" TEXT NOT NULL,
    "cleIdempotence" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EngagementDepense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HistoriqueEngagement" (
    "id" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "action" "ActionEngagement" NOT NULL,
    "statutAvant" "StatutEngagement",
    "statutApres" "StatutEngagement" NOT NULL,
    "motif" TEXT,
    "details" JSONB,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistoriqueEngagement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceDepense" (
    "id" TEXT NOT NULL,
    "engagementId" TEXT NOT NULL,
    "fichierId" TEXT NOT NULL,
    "ajouteParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceDepense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EngagementDepense_numero_key" ON "EngagementDepense"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "EngagementDepense_cleIdempotence_key" ON "EngagementDepense"("cleIdempotence");

-- CreateIndex
CREATE INDEX "EngagementDepense_statut_updatedAt_idx" ON "EngagementDepense"("statut", "updatedAt");

-- CreateIndex
CREATE INDEX "EngagementDepense_createurId_createdAt_idx" ON "EngagementDepense"("createurId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EngagementDepense_registreNumerotationId_annee_sequence_key" ON "EngagementDepense"("registreNumerotationId", "annee", "sequence");

-- CreateIndex
CREATE INDEX "HistoriqueEngagement_engagementId_createdAt_idx" ON "HistoriqueEngagement"("engagementId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PieceDepense_fichierId_key" ON "PieceDepense"("fichierId");

-- CreateIndex
CREATE INDEX "PieceDepense_engagementId_createdAt_idx" ON "PieceDepense"("engagementId", "createdAt");

-- AddForeignKey
ALTER TABLE "EngagementDepense" ADD CONSTRAINT "EngagementDepense_registreNumerotationId_fkey" FOREIGN KEY ("registreNumerotationId") REFERENCES "RegistreNumerotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EngagementDepense" ADD CONSTRAINT "EngagementDepense_createurId_fkey" FOREIGN KEY ("createurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueEngagement" ADD CONSTRAINT "HistoriqueEngagement_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "EngagementDepense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueEngagement" ADD CONSTRAINT "HistoriqueEngagement_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDepense" ADD CONSTRAINT "PieceDepense_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "EngagementDepense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDepense" ADD CONSTRAINT "PieceDepense_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDepense" ADD CONSTRAINT "PieceDepense_ajouteParId_fkey" FOREIGN KEY ("ajouteParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contraintes de cohérence (ajoutées à la main, ignorées par migrate diff).
ALTER TABLE "EngagementDepense" ADD CONSTRAINT "EngagementDepense_montant_check" CHECK ("montant" > 0);
ALTER TABLE "EngagementDepense" ADD CONSTRAINT "EngagementDepense_version_check" CHECK ("version" >= 1);
-- Numéro, registre, année et séquence vont ensemble.
ALTER TABLE "EngagementDepense" ADD CONSTRAINT "EngagementDepense_numero_check"
  CHECK (
    ("numero" IS NULL) = ("registreNumerotationId" IS NULL)
    AND ("numero" IS NULL) = ("annee" IS NULL)
    AND ("numero" IS NULL) = ("sequence" IS NULL)
  );
-- Un brouillon n'a jamais été transmis (pas de numéro) ; tout dossier entré
-- dans la chaîne en a un.
ALTER TABLE "EngagementDepense" ADD CONSTRAINT "EngagementDepense_numero_statut_check"
  CHECK (
    ("statut" <> 'BROUILLON' OR "numero" IS NULL)
    AND ("statut" NOT IN ('SOUMIS_CONTROLE', 'VISE', 'SIGNE', 'PRIS_EN_CHARGE', 'REJETE') OR "numero" IS NOT NULL)
  );
-- Motif de rejet présent si et seulement si le dossier est rejeté.
ALTER TABLE "EngagementDepense" ADD CONSTRAINT "EngagementDepense_motifRejet_check"
  CHECK (("statut" = 'REJETE') = ("motifRejet" IS NOT NULL));
-- Rejet et annulation toujours motivés.
ALTER TABLE "HistoriqueEngagement" ADD CONSTRAINT "HistoriqueEngagement_motif_check"
  CHECK ("action" NOT IN ('REJET', 'ANNULATION') OR "motif" IS NOT NULL);
