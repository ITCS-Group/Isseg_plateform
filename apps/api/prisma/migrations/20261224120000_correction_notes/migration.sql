-- Correction des notes après publication (chantier N-06).
--
-- REGLES_IMPLEMENTATION § 6.1 : une note validée n'est modifiable que par un
-- workflow de correction formel. Une demande motivée vise une ou plusieurs
-- notes d'un lot publié ; elle est approuvée ou refusée par un autre compte
-- que le demandeur ; l'approbation applique la version rectificative du lot
-- (`LotNotes.versionRectificative`, `CorrectionNotes.numeroRectificatif`).
--
-- Une demande peut citer une réclamation fondée du même lot (N-05) :
-- l'approbation la fait passer au nouveau statut CORRIGEE (valeur ajoutée à
-- l'énumération et non utilisée dans cette migration, ce que PostgreSQL
-- exige pour un ALTER TYPE ... ADD VALUE en transaction).
--
-- Migration additive, sans perte : nouvelle colonne avec valeur par défaut,
-- deux tables, un type énuméré, une valeur d'énumération, et des contraintes
-- CHECK écrites à la main (Prisma ne les exprime pas) en fin de fichier.

-- AlterEnum
ALTER TYPE "StatutReclamationNotes" ADD VALUE 'CORRIGEE';

-- CreateEnum
CREATE TYPE "StatutCorrectionNotes" AS ENUM ('EN_ATTENTE', 'APPROUVEE', 'REFUSEE');

-- AlterTable
ALTER TABLE "LotNotes" ADD COLUMN     "versionRectificative" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "CorrectionNotes" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "demandeurId" TEXT NOT NULL,
    "motif" TEXT NOT NULL,
    "reclamationId" TEXT,
    "statut" "StatutCorrectionNotes" NOT NULL DEFAULT 'EN_ATTENTE',
    "version" INTEGER NOT NULL DEFAULT 1,
    "decideurId" TEXT,
    "motifDecision" TEXT,
    "decideLe" TIMESTAMP(3),
    "numeroRectificatif" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorrectionNotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LigneCorrectionNotes" (
    "id" TEXT NOT NULL,
    "correctionId" TEXT NOT NULL,
    "noteEtudiantId" TEXT NOT NULL,
    "ancienneValeur" DECIMAL(65,30) NOT NULL,
    "nouvelleValeur" DECIMAL(65,30) NOT NULL,

    CONSTRAINT "LigneCorrectionNotes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CorrectionNotes_lotId_createdAt_idx" ON "CorrectionNotes"("lotId", "createdAt");

-- CreateIndex
CREATE INDEX "CorrectionNotes_statut_createdAt_idx" ON "CorrectionNotes"("statut", "createdAt");

-- CreateIndex
CREATE INDEX "CorrectionNotes_demandeurId_idx" ON "CorrectionNotes"("demandeurId");

-- CreateIndex
CREATE INDEX "CorrectionNotes_reclamationId_idx" ON "CorrectionNotes"("reclamationId");

-- CreateIndex
CREATE UNIQUE INDEX "CorrectionNotes_lotId_numeroRectificatif_key" ON "CorrectionNotes"("lotId", "numeroRectificatif");

-- CreateIndex
CREATE INDEX "LigneCorrectionNotes_noteEtudiantId_idx" ON "LigneCorrectionNotes"("noteEtudiantId");

-- CreateIndex
CREATE UNIQUE INDEX "LigneCorrectionNotes_correctionId_noteEtudiantId_key" ON "LigneCorrectionNotes"("correctionId", "noteEtudiantId");

-- AddForeignKey
ALTER TABLE "CorrectionNotes" ADD CONSTRAINT "CorrectionNotes_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "LotNotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionNotes" ADD CONSTRAINT "CorrectionNotes_demandeurId_fkey" FOREIGN KEY ("demandeurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionNotes" ADD CONSTRAINT "CorrectionNotes_decideurId_fkey" FOREIGN KEY ("decideurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionNotes" ADD CONSTRAINT "CorrectionNotes_reclamationId_fkey" FOREIGN KEY ("reclamationId") REFERENCES "ReclamationNotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneCorrectionNotes" ADD CONSTRAINT "LigneCorrectionNotes_correctionId_fkey" FOREIGN KEY ("correctionId") REFERENCES "CorrectionNotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneCorrectionNotes" ADD CONSTRAINT "LigneCorrectionNotes_noteEtudiantId_fkey" FOREIGN KEY ("noteEtudiantId") REFERENCES "NoteEtudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes de cohérence (manuelles).

-- Le motif d'une demande n'est jamais vide.
ALTER TABLE "CorrectionNotes" ADD CONSTRAINT "CorrectionNotes_motif_non_vide_check"
    CHECK (length(btrim("motif")) > 0);

-- Statut et décision cohérents : une demande en attente n'a ni décideur ni
-- décision ; une approbation porte un numéro de version rectificative ; un
-- refus porte un motif non vide et aucun numéro.
ALTER TABLE "CorrectionNotes" ADD CONSTRAINT "CorrectionNotes_decision_coherente_check"
    CHECK (
        ("statut" = 'EN_ATTENTE' AND "decideurId" IS NULL AND "decideLe" IS NULL
            AND "motifDecision" IS NULL AND "numeroRectificatif" IS NULL)
        OR ("statut" = 'APPROUVEE' AND "decideurId" IS NOT NULL AND "decideLe" IS NOT NULL
            AND "numeroRectificatif" IS NOT NULL AND "numeroRectificatif" > 0)
        OR ("statut" = 'REFUSEE' AND "decideurId" IS NOT NULL AND "decideLe" IS NOT NULL
            AND "numeroRectificatif" IS NULL AND length(btrim(coalesce("motifDecision", ''))) > 0)
    );

-- Séparation des rôles (REGLES § 2 règle 2) : personne ne décide sa propre demande.
ALTER TABLE "CorrectionNotes" ADD CONSTRAINT "CorrectionNotes_decideur_distinct_check"
    CHECK ("decideurId" IS NULL OR "decideurId" <> "demandeurId");

-- Une ligne propose une valeur positive ou nulle, différente de l'ancienne.
ALTER TABLE "LigneCorrectionNotes" ADD CONSTRAINT "LigneCorrectionNotes_valeurs_check"
    CHECK ("nouvelleValeur" >= 0 AND "nouvelleValeur" <> "ancienneValeur");

-- Le numéro de version rectificative d'un lot n'est jamais négatif.
ALTER TABLE "LotNotes" ADD CONSTRAINT "LotNotes_versionRectificative_check"
    CHECK ("versionRectificative" >= 0);
