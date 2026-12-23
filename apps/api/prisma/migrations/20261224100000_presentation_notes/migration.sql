-- Présentation des notes aux étudiants avant la section (chantier N-02b,
-- REGLES_IMPLEMENTATION § 6.1) : nouvelle étape du circuit, présentations
-- par lot et réponses des étudiants (validation, contestation motivée ou
-- absence de réaction à l'échéance). Ajouts seulement, aucune donnée
-- modifiée.

-- AlterEnum : la nouvelle valeur n'est utilisée par aucune instruction de
-- cette migration (une valeur ajoutée n'est utilisable qu'après validation).
ALTER TYPE "EtapeCircuitNotes" ADD VALUE 'PRESENTATION_ETUDIANTS' AFTER 'SAISIE_ENSEIGNANT';

-- CreateEnum
CREATE TYPE "ReponsePresentationNotes" AS ENUM ('EN_ATTENTE', 'VALIDE', 'CONTESTE', 'SANS_REACTION');

-- CreateTable
CREATE TABLE "PresentationLotNotes" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "ouverteLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "echeance" TIMESTAMP(3) NOT NULL,
    "nombreEtudiants" INTEGER NOT NULL,
    "nombreValidees" INTEGER NOT NULL DEFAULT 0,
    "nombreContestees" INTEGER NOT NULL DEFAULT 0,
    "clotureeLe" TIMESTAMP(3),
    "nombreSansReaction" INTEGER,
    "transmise" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PresentationLotNotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReponsePresentationEtudiant" (
    "id" TEXT NOT NULL,
    "presentationId" TEXT NOT NULL,
    "etudiantId" TEXT NOT NULL,
    "reponse" "ReponsePresentationNotes" NOT NULL DEFAULT 'EN_ATTENTE',
    "motif" TEXT,
    "reponduLe" TIMESTAMP(3),
    "traiteeLe" TIMESTAMP(3),
    "traitement" TEXT,
    "traiteParId" TEXT,

    CONSTRAINT "ReponsePresentationEtudiant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PresentationLotNotes_lotId_numero_key" ON "PresentationLotNotes"("lotId", "numero");

-- CreateIndex
CREATE INDEX "ReponsePresentationEtudiant_etudiantId_idx" ON "ReponsePresentationEtudiant"("etudiantId");

-- CreateIndex
CREATE INDEX "ReponsePresentationEtudiant_presentationId_reponse_idx" ON "ReponsePresentationEtudiant"("presentationId", "reponse");

-- CreateIndex
CREATE UNIQUE INDEX "ReponsePresentationEtudiant_presentationId_etudiantId_key" ON "ReponsePresentationEtudiant"("presentationId", "etudiantId");

-- AddForeignKey
ALTER TABLE "PresentationLotNotes" ADD CONSTRAINT "PresentationLotNotes_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "LotNotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReponsePresentationEtudiant" ADD CONSTRAINT "ReponsePresentationEtudiant_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "PresentationLotNotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReponsePresentationEtudiant" ADD CONSTRAINT "ReponsePresentationEtudiant_etudiantId_fkey" FOREIGN KEY ("etudiantId") REFERENCES "Etudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReponsePresentationEtudiant" ADD CONSTRAINT "ReponsePresentationEtudiant_traiteParId_fkey" FOREIGN KEY ("traiteParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Contraintes de cohérence (ajoutées à la main, hors du schéma Prisma).
-- Une présentation a une échéance postérieure à son ouverture, des compteurs
-- positifs ou nuls, et le nombre de non-réponses n'est connu qu'à la clôture.
ALTER TABLE "PresentationLotNotes" ADD CONSTRAINT "PresentationLotNotes_coherence_check" CHECK (
    "numero" >= 1
    AND "echeance" > "ouverteLe"
    AND "nombreEtudiants" >= 0
    AND "nombreValidees" >= 0
    AND "nombreContestees" >= 0
    AND "nombreValidees" + "nombreContestees" <= "nombreEtudiants"
    AND ("clotureeLe" IS NULL) = ("nombreSansReaction" IS NULL)
    AND ("nombreSansReaction" IS NULL OR "nombreSansReaction" >= 0)
    AND (NOT "transmise" OR "clotureeLe" IS NOT NULL)
);

-- Une réponse en attente n'a pas de date, toute autre en a une. Une
-- contestation est motivée ; seule une contestation peut être traitée, et
-- un traitement a toujours sa date et son texte (son auteur est dans
-- `traiteParId` et dans le journal d'audit).
ALTER TABLE "ReponsePresentationEtudiant" ADD CONSTRAINT "ReponsePresentationEtudiant_coherence_check" CHECK (
    (("reponse" = 'EN_ATTENTE') = ("reponduLe" IS NULL))
    AND (("reponse" = 'CONTESTE') = ("motif" IS NOT NULL AND length(btrim("motif")) > 0))
    AND ("traiteeLe" IS NULL) = ("traitement" IS NULL)
    AND ("traiteeLe" IS NULL OR ("reponse" = 'CONTESTE' AND length(btrim("traitement")) > 0))
);
