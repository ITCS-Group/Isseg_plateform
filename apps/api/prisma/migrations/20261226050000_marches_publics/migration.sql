-- Marchés publics (chantier F-06) : plan de passation par exercice, lignes
-- de marchés prévus, marchés suivis de la planification à la liquidation
-- (échéance interne par étape, historique, alertes de dépassement), lien
-- vers l'engagement (F-02) et les liquidations (F-04).

-- CreateEnum
CREATE TYPE "StatutMarche" AS ENUM ('PLANIFIE', 'EN_PASSATION', 'ATTRIBUE', 'EN_EXECUTION', 'CONTROLE', 'LIQUIDE', 'INFRUCTUEUX', 'ANNULE');

-- CreateTable
CREATE TABLE "PlanPassation" (
    "id" TEXT NOT NULL,
    "exercice" INTEGER NOT NULL,
    "intitule" TEXT NOT NULL,
    "observations" TEXT,
    "createurId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlanPassation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LignePlanPassation" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "numeroLigne" INTEGER NOT NULL,
    "objet" TEXT NOT NULL,
    "typeMarche" TEXT NOT NULL,
    "modePassation" TEXT NOT NULL,
    "montantEstime" DECIMAL(15,2) NOT NULL,
    "dateLancementPrevue" DATE,
    "dateAttributionPrevue" DATE,
    "dateFinPrevue" DATE,
    "observations" TEXT,
    "createurId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LignePlanPassation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Marche" (
    "id" TEXT NOT NULL,
    "ligneId" TEXT NOT NULL,
    "reference" TEXT,
    "objet" TEXT NOT NULL,
    "statut" "StatutMarche" NOT NULL DEFAULT 'PLANIFIE',
    "etapeDepuis" TIMESTAMP(3) NOT NULL,
    "echeanceEtape" TIMESTAMP(3),
    "titulaire" TEXT,
    "montantAttribue" DECIMAL(15,2),
    "dateAttribution" DATE,
    "engagementId" TEXT,
    "dateReception" DATE,
    "motifCloture" TEXT,
    "alertes" INTEGER NOT NULL DEFAULT 0,
    "derniereAlerteLe" TIMESTAMP(3),
    "createurId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Marche_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarcheLiquidation" (
    "marcheId" TEXT NOT NULL,
    "liquidationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarcheLiquidation_pkey" PRIMARY KEY ("marcheId","liquidationId")
);

-- CreateTable
CREATE TABLE "HistoriqueMarche" (
    "id" TEXT NOT NULL,
    "marcheId" TEXT NOT NULL,
    "statutAvant" "StatutMarche",
    "statutApres" "StatutMarche" NOT NULL,
    "echeance" TIMESTAMP(3),
    "motif" TEXT,
    "details" JSONB,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistoriqueMarche_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlanPassation_exercice_key" ON "PlanPassation"("exercice");

-- CreateIndex
CREATE UNIQUE INDEX "LignePlanPassation_planId_numeroLigne_key" ON "LignePlanPassation"("planId", "numeroLigne");

-- CreateIndex
CREATE UNIQUE INDEX "Marche_reference_key" ON "Marche"("reference");

-- CreateIndex
CREATE INDEX "Marche_ligneId_statut_idx" ON "Marche"("ligneId", "statut");

-- CreateIndex
CREATE INDEX "Marche_statut_echeanceEtape_idx" ON "Marche"("statut", "echeanceEtape");

-- CreateIndex
CREATE INDEX "Marche_engagementId_idx" ON "Marche"("engagementId");

-- CreateIndex
CREATE UNIQUE INDEX "MarcheLiquidation_liquidationId_key" ON "MarcheLiquidation"("liquidationId");

-- CreateIndex
CREATE INDEX "HistoriqueMarche_marcheId_createdAt_idx" ON "HistoriqueMarche"("marcheId", "createdAt");

-- AddForeignKey
ALTER TABLE "PlanPassation" ADD CONSTRAINT "PlanPassation_createurId_fkey" FOREIGN KEY ("createurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LignePlanPassation" ADD CONSTRAINT "LignePlanPassation_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PlanPassation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LignePlanPassation" ADD CONSTRAINT "LignePlanPassation_createurId_fkey" FOREIGN KEY ("createurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_ligneId_fkey" FOREIGN KEY ("ligneId") REFERENCES "LignePlanPassation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_engagementId_fkey" FOREIGN KEY ("engagementId") REFERENCES "EngagementDepense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_createurId_fkey" FOREIGN KEY ("createurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarcheLiquidation" ADD CONSTRAINT "MarcheLiquidation_marcheId_fkey" FOREIGN KEY ("marcheId") REFERENCES "Marche"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarcheLiquidation" ADD CONSTRAINT "MarcheLiquidation_liquidationId_fkey" FOREIGN KEY ("liquidationId") REFERENCES "LiquidationDepense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueMarche" ADD CONSTRAINT "HistoriqueMarche_marcheId_fkey" FOREIGN KEY ("marcheId") REFERENCES "Marche"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueMarche" ADD CONSTRAINT "HistoriqueMarche_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes de cohérence (ajoutées à la main, ignorées par migrate diff).
-- « Au plus un marché en cours par ligne » est vérifié par le service, sous
-- verrou de la ligne du plan.
ALTER TABLE "PlanPassation" ADD CONSTRAINT "PlanPassation_exercice_check" CHECK ("exercice" BETWEEN 2000 AND 2100);
ALTER TABLE "PlanPassation" ADD CONSTRAINT "PlanPassation_version_check" CHECK ("version" >= 1);
ALTER TABLE "LignePlanPassation" ADD CONSTRAINT "LignePlanPassation_montantEstime_check" CHECK ("montantEstime" > 0);
ALTER TABLE "LignePlanPassation" ADD CONSTRAINT "LignePlanPassation_numeroLigne_check" CHECK ("numeroLigne" >= 1);
ALTER TABLE "LignePlanPassation" ADD CONSTRAINT "LignePlanPassation_version_check" CHECK ("version" >= 1);
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_version_check" CHECK ("version" >= 1);
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_alertes_check" CHECK ("alertes" >= 0);
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_montantAttribue_check"
  CHECK ("montantAttribue" IS NULL OR "montantAttribue" > 0);
-- Motif présent si et seulement si le marché est infructueux ou annulé.
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_motifCloture_check"
  CHECK (("statut" IN ('INFRUCTUEUX', 'ANNULE')) = ("motifCloture" IS NOT NULL));
-- Échéance interne présente si et seulement si le marché n'est pas terminé.
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_echeanceEtape_check"
  CHECK (("statut" IN ('LIQUIDE', 'INFRUCTUEUX', 'ANNULE')) = ("echeanceEtape" IS NULL));
-- Attribution renseignée à partir de l'attribution.
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_attribution_check"
  CHECK (
    "statut" NOT IN ('ATTRIBUE', 'EN_EXECUTION', 'CONTROLE', 'LIQUIDE')
    OR ("titulaire" IS NOT NULL AND "montantAttribue" IS NOT NULL AND "dateAttribution" IS NOT NULL)
  );
-- Réception renseignée à partir du contrôle.
ALTER TABLE "Marche" ADD CONSTRAINT "Marche_reception_check"
  CHECK ("statut" NOT IN ('CONTROLE', 'LIQUIDE') OR "dateReception" IS NOT NULL);
-- Fin anticipée toujours motivée.
ALTER TABLE "HistoriqueMarche" ADD CONSTRAINT "HistoriqueMarche_motif_check"
  CHECK ("statutApres" NOT IN ('INFRUCTUEUX', 'ANNULE') OR "motif" IS NOT NULL);
