-- N-05 : réclamations des étudiants sur les notes publiées.
--
-- Une réclamation est déposée par un étudiant pendant la période de
-- réclamation ouverte à la publication du lot (durée en configuration,
-- NOTES_RECLAMATION_DUREE_JOURS), instruite et décidée par la section. Elle
-- ne modifie aucune note : une réclamation fondée attend une correction
-- formelle (N-06). Chaque transition est historisée dans
-- EvenementReclamationNotes. Migration additive, sans perte.

-- CreateEnum
CREATE TYPE "StatutReclamationNotes" AS ENUM ('DEPOSEE', 'FONDEE', 'NON_FONDEE');

-- CreateTable
CREATE TABLE "ReclamationNotes" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "etudiantId" TEXT NOT NULL,
    "noteId" TEXT,
    "motif" TEXT NOT NULL,
    "statut" "StatutReclamationNotes" NOT NULL DEFAULT 'DEPOSEE',
    "deposeeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decideeLe" TIMESTAMP(3),
    "deciderId" TEXT,
    "motifDecision" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReclamationNotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvenementReclamationNotes" (
    "id" TEXT NOT NULL,
    "reclamationId" TEXT NOT NULL,
    "statut" "StatutReclamationNotes" NOT NULL,
    "acteurId" TEXT NOT NULL,
    "commentaire" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvenementReclamationNotes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReclamationNotes_lotId_statut_idx" ON "ReclamationNotes"("lotId", "statut");

-- CreateIndex
CREATE INDEX "ReclamationNotes_etudiantId_deposeeLe_idx" ON "ReclamationNotes"("etudiantId", "deposeeLe");

-- CreateIndex
CREATE INDEX "EvenementReclamationNotes_reclamationId_createdAt_idx" ON "EvenementReclamationNotes"("reclamationId", "createdAt");

-- AddForeignKey
ALTER TABLE "ReclamationNotes" ADD CONSTRAINT "ReclamationNotes_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "LotNotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReclamationNotes" ADD CONSTRAINT "ReclamationNotes_etudiantId_fkey" FOREIGN KEY ("etudiantId") REFERENCES "Etudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReclamationNotes" ADD CONSTRAINT "ReclamationNotes_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "NoteEtudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReclamationNotes" ADD CONSTRAINT "ReclamationNotes_deciderId_fkey" FOREIGN KEY ("deciderId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvenementReclamationNotes" ADD CONSTRAINT "EvenementReclamationNotes_reclamationId_fkey" FOREIGN KEY ("reclamationId") REFERENCES "ReclamationNotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvenementReclamationNotes" ADD CONSTRAINT "EvenementReclamationNotes_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes ajoutées à la main (non exprimables dans le schéma Prisma) :
-- motif de réclamation non vide ; décision (date, auteur, motif non vide)
-- absente tant que la réclamation est DEPOSEE, complète ensuite.
ALTER TABLE "ReclamationNotes" ADD CONSTRAINT "ReclamationNotes_motif_non_vide_check"
    CHECK (length(btrim("motif")) > 0);

ALTER TABLE "ReclamationNotes" ADD CONSTRAINT "ReclamationNotes_decision_coherente_check"
    CHECK (
        ("statut" = 'DEPOSEE'
            AND "decideeLe" IS NULL AND "deciderId" IS NULL AND "motifDecision" IS NULL)
        OR ("statut" <> 'DEPOSEE'
            AND "decideeLe" IS NOT NULL AND "deciderId" IS NOT NULL
            AND "motifDecision" IS NOT NULL AND length(btrim("motifDecision")) > 0)
    );
