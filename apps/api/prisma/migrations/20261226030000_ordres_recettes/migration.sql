-- Ordre de recettes et suivi des subventions trimestrielles (chantier F-05) :
-- ordre saisi en brouillon, émis (numéro contrôlé B-06a, signataires
-- notifiés), recouvré par l'agence comptable ou annulé avec motif ;
-- échéancier des subventions de l'État par exercice et trimestre et
-- réceptions constatées. Les frais d'inscription, payés sur
-- parcoursupguinee.org, ne sont jamais une recette de l'ISSEG.

-- CreateEnum
CREATE TYPE "OrigineRecette" AS ENUM ('SUBVENTION_ETAT', 'AUTRE');

-- CreateEnum
CREATE TYPE "StatutOrdreRecettes" AS ENUM ('BROUILLON', 'EMIS', 'RECOUVRE', 'ANNULE');

-- CreateEnum
CREATE TYPE "ActionOrdreRecettes" AS ENUM ('CREATION', 'MODIFICATION', 'EMISSION', 'RECOUVREMENT', 'ANNULATION');

-- CreateTable
CREATE TABLE "OrdreRecettes" (
    "id" TEXT NOT NULL,
    "numero" TEXT,
    "registreNumerotationId" TEXT,
    "annee" INTEGER,
    "sequence" INTEGER,
    "objet" TEXT NOT NULL,
    "origine" "OrigineRecette" NOT NULL,
    "debiteur" TEXT,
    "montant" DECIMAL(15,2) NOT NULL,
    "exercice" INTEGER NOT NULL,
    "imputationBudgetaire" TEXT,
    "observations" TEXT,
    "statut" "StatutOrdreRecettes" NOT NULL DEFAULT 'BROUILLON',
    "dateRecouvrement" DATE,
    "referenceRecouvrement" TEXT,
    "motifAnnulation" TEXT,
    "createurId" TEXT NOT NULL,
    "cleIdempotence" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrdreRecettes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HistoriqueOrdreRecettes" (
    "id" TEXT NOT NULL,
    "ordreId" TEXT NOT NULL,
    "action" "ActionOrdreRecettes" NOT NULL,
    "statutAvant" "StatutOrdreRecettes",
    "statutApres" "StatutOrdreRecettes" NOT NULL,
    "motif" TEXT,
    "details" JSONB,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistoriqueOrdreRecettes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceOrdreRecettes" (
    "id" TEXT NOT NULL,
    "ordreId" TEXT NOT NULL,
    "fichierId" TEXT NOT NULL,
    "ajouteParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceOrdreRecettes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubventionTrimestrielle" (
    "id" TEXT NOT NULL,
    "exercice" INTEGER NOT NULL,
    "trimestre" INTEGER NOT NULL,
    "montantAttendu" DECIMAL(15,2) NOT NULL,
    "montantRecu" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "dateEcheance" DATE NOT NULL,
    "observations" TEXT,
    "creeParId" TEXT NOT NULL,
    "alertes" INTEGER NOT NULL DEFAULT 0,
    "derniereAlerteLe" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubventionTrimestrielle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceptionSubvention" (
    "id" TEXT NOT NULL,
    "subventionId" TEXT NOT NULL,
    "dateReception" DATE NOT NULL,
    "montant" DECIMAL(15,2) NOT NULL,
    "ordreRecettesId" TEXT,
    "reference" TEXT,
    "observations" TEXT,
    "saisieParId" TEXT NOT NULL,
    "annuleeLe" TIMESTAMP(3),
    "annuleeParId" TEXT,
    "motifAnnulation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReceptionSubvention_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrdreRecettes_numero_key" ON "OrdreRecettes"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "OrdreRecettes_cleIdempotence_key" ON "OrdreRecettes"("cleIdempotence");

-- CreateIndex
CREATE INDEX "OrdreRecettes_statut_updatedAt_idx" ON "OrdreRecettes"("statut", "updatedAt");

-- CreateIndex
CREATE INDEX "OrdreRecettes_exercice_origine_idx" ON "OrdreRecettes"("exercice", "origine");

-- CreateIndex
CREATE INDEX "OrdreRecettes_createurId_createdAt_idx" ON "OrdreRecettes"("createurId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrdreRecettes_registreNumerotationId_annee_sequence_key" ON "OrdreRecettes"("registreNumerotationId", "annee", "sequence");

-- CreateIndex
CREATE INDEX "HistoriqueOrdreRecettes_ordreId_createdAt_idx" ON "HistoriqueOrdreRecettes"("ordreId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PieceOrdreRecettes_fichierId_key" ON "PieceOrdreRecettes"("fichierId");

-- CreateIndex
CREATE INDEX "PieceOrdreRecettes_ordreId_createdAt_idx" ON "PieceOrdreRecettes"("ordreId", "createdAt");

-- CreateIndex
CREATE INDEX "SubventionTrimestrielle_dateEcheance_idx" ON "SubventionTrimestrielle"("dateEcheance");

-- CreateIndex
CREATE UNIQUE INDEX "SubventionTrimestrielle_exercice_trimestre_key" ON "SubventionTrimestrielle"("exercice", "trimestre");

-- CreateIndex
CREATE INDEX "ReceptionSubvention_subventionId_dateReception_idx" ON "ReceptionSubvention"("subventionId", "dateReception");

-- CreateIndex
CREATE INDEX "ReceptionSubvention_ordreRecettesId_idx" ON "ReceptionSubvention"("ordreRecettesId");

-- AddForeignKey
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_registreNumerotationId_fkey" FOREIGN KEY ("registreNumerotationId") REFERENCES "RegistreNumerotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_createurId_fkey" FOREIGN KEY ("createurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueOrdreRecettes" ADD CONSTRAINT "HistoriqueOrdreRecettes_ordreId_fkey" FOREIGN KEY ("ordreId") REFERENCES "OrdreRecettes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueOrdreRecettes" ADD CONSTRAINT "HistoriqueOrdreRecettes_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceOrdreRecettes" ADD CONSTRAINT "PieceOrdreRecettes_ordreId_fkey" FOREIGN KEY ("ordreId") REFERENCES "OrdreRecettes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceOrdreRecettes" ADD CONSTRAINT "PieceOrdreRecettes_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceOrdreRecettes" ADD CONSTRAINT "PieceOrdreRecettes_ajouteParId_fkey" FOREIGN KEY ("ajouteParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubventionTrimestrielle" ADD CONSTRAINT "SubventionTrimestrielle_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceptionSubvention" ADD CONSTRAINT "ReceptionSubvention_subventionId_fkey" FOREIGN KEY ("subventionId") REFERENCES "SubventionTrimestrielle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceptionSubvention" ADD CONSTRAINT "ReceptionSubvention_ordreRecettesId_fkey" FOREIGN KEY ("ordreRecettesId") REFERENCES "OrdreRecettes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceptionSubvention" ADD CONSTRAINT "ReceptionSubvention_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceptionSubvention" ADD CONSTRAINT "ReceptionSubvention_annuleeParId_fkey" FOREIGN KEY ("annuleeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes de cohérence (ajoutées à la main, ignorées par migrate diff).
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_montant_check" CHECK ("montant" > 0);
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_version_check" CHECK ("version" >= 1);
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_exercice_check" CHECK ("exercice" BETWEEN 2000 AND 2100);
-- Une recette d'origine AUTRE désigne toujours sa partie versante.
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_debiteur_check"
  CHECK ("origine" <> 'AUTRE' OR "debiteur" IS NOT NULL);
-- Numéro, registre, année et séquence vont ensemble.
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_numero_check"
  CHECK (
    ("numero" IS NULL) = ("registreNumerotationId" IS NULL)
    AND ("numero" IS NULL) = ("annee" IS NULL)
    AND ("numero" IS NULL) = ("sequence" IS NULL)
  );
-- Un brouillon n'a pas de numéro ; un ordre émis ou recouvré en a un.
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_numero_statut_check"
  CHECK (
    ("statut" <> 'BROUILLON' OR "numero" IS NULL)
    AND ("statut" NOT IN ('EMIS', 'RECOUVRE') OR "numero" IS NOT NULL)
  );
-- Date de recouvrement présente si et seulement si l'ordre est recouvré.
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_recouvrement_check"
  CHECK (("statut" = 'RECOUVRE') = ("dateRecouvrement" IS NOT NULL));
-- Motif d'annulation présent si et seulement si l'ordre est annulé.
ALTER TABLE "OrdreRecettes" ADD CONSTRAINT "OrdreRecettes_motifAnnulation_check"
  CHECK (("statut" = 'ANNULE') = ("motifAnnulation" IS NOT NULL));
-- Annulation toujours motivée.
ALTER TABLE "HistoriqueOrdreRecettes" ADD CONSTRAINT "HistoriqueOrdreRecettes_motif_check"
  CHECK ("action" <> 'ANNULATION' OR "motif" IS NOT NULL);

ALTER TABLE "SubventionTrimestrielle" ADD CONSTRAINT "SubventionTrimestrielle_trimestre_check"
  CHECK ("trimestre" BETWEEN 1 AND 4);
ALTER TABLE "SubventionTrimestrielle" ADD CONSTRAINT "SubventionTrimestrielle_exercice_check"
  CHECK ("exercice" BETWEEN 2000 AND 2100);
ALTER TABLE "SubventionTrimestrielle" ADD CONSTRAINT "SubventionTrimestrielle_montantAttendu_check"
  CHECK ("montantAttendu" > 0);
ALTER TABLE "SubventionTrimestrielle" ADD CONSTRAINT "SubventionTrimestrielle_montantRecu_check"
  CHECK ("montantRecu" >= 0);
ALTER TABLE "SubventionTrimestrielle" ADD CONSTRAINT "SubventionTrimestrielle_version_check"
  CHECK ("version" >= 1 AND "alertes" >= 0);

ALTER TABLE "ReceptionSubvention" ADD CONSTRAINT "ReceptionSubvention_montant_check" CHECK ("montant" > 0);
-- Date, auteur et motif d'annulation vont ensemble.
ALTER TABLE "ReceptionSubvention" ADD CONSTRAINT "ReceptionSubvention_annulation_check"
  CHECK (
    ("annuleeLe" IS NULL) = ("annuleeParId" IS NULL)
    AND ("annuleeLe" IS NULL) = ("motifAnnulation" IS NULL)
  );
