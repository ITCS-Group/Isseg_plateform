-- Congés académiques (chantier S-06).
--
-- Demande de congé constituée par la Scolarité pour un étudiant inscrit,
-- instruite par le circuit CONGE_ACADEMIQUE (C-04 : avis de la Scolarité,
-- décision du directeur général), pièces justificatives déposées par le
-- stockage (B-04). Un congé accordé couvrant la date du jour rend l'étudiant
-- irrégulier (S-01b). Création seulement : aucune table existante n'est
-- modifiée.

-- CreateEnum
CREATE TYPE "StatutCongeAcademique" AS ENUM ('BROUILLON', 'EN_INSTRUCTION', 'ACCORDE', 'REFUSE', 'ANNULE');

-- CreateTable
CREATE TABLE "CongeAcademique" (
    "id" TEXT NOT NULL,
    "etudiantId" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "motif" TEXT NOT NULL,
    "justification" TEXT NOT NULL,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE NOT NULL,
    "statut" "StatutCongeAcademique" NOT NULL DEFAULT 'BROUILLON',
    "etudiantEnCoursId" TEXT,
    "instanceCircuitId" TEXT,
    "saisieParId" TEXT NOT NULL,
    "soumisLe" TIMESTAMP(3),
    "decideLe" TIMESTAMP(3),
    "decideParId" TEXT,
    "commentaireDecision" TEXT,
    "annuleLe" TIMESTAMP(3),
    "annuleParId" TEXT,
    "motifAnnulation" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CongeAcademique_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceConge" (
    "id" TEXT NOT NULL,
    "congeId" TEXT NOT NULL,
    "fichierId" TEXT NOT NULL,
    "ajouteParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceConge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CongeAcademique_etudiantEnCoursId_key" ON "CongeAcademique"("etudiantEnCoursId");

-- CreateIndex
CREATE UNIQUE INDEX "CongeAcademique_instanceCircuitId_key" ON "CongeAcademique"("instanceCircuitId");

-- CreateIndex
CREATE INDEX "CongeAcademique_etudiantId_statut_dateDebut_idx" ON "CongeAcademique"("etudiantId", "statut", "dateDebut");

-- CreateIndex
CREATE INDEX "CongeAcademique_statut_createdAt_idx" ON "CongeAcademique"("statut", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PieceConge_fichierId_key" ON "PieceConge"("fichierId");

-- CreateIndex
CREATE INDEX "PieceConge_congeId_createdAt_idx" ON "PieceConge"("congeId", "createdAt");

-- AddForeignKey
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_etudiantId_fkey" FOREIGN KEY ("etudiantId") REFERENCES "Etudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeUniversitaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_instanceCircuitId_fkey" FOREIGN KEY ("instanceCircuitId") REFERENCES "InstanceCircuit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_decideParId_fkey" FOREIGN KEY ("decideParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_annuleParId_fkey" FOREIGN KEY ("annuleParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceConge" ADD CONSTRAINT "PieceConge_congeId_fkey" FOREIGN KEY ("congeId") REFERENCES "CongeAcademique"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceConge" ADD CONSTRAINT "PieceConge_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceConge" ADD CONSTRAINT "PieceConge_ajouteParId_fkey" FOREIGN KEY ("ajouteParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes de cohérence (hors schéma Prisma). « IS NOT DISTINCT FROM » et
-- « IS NULL » explicites : une comparaison « = » avec NULL vaut NULL, et un
-- CHECK qui vaut NULL est accepté.

-- Période ordonnée (dernier jour inclus).
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_periode_check" CHECK ("dateFin" >= "dateDebut");

-- Une seule demande en cours par étudiant : la copie « en cours » (index
-- unique) existe pour un brouillon ou une demande en instruction, jamais après.
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_en_cours_check" CHECK (
  ("statut" IN ('BROUILLON', 'EN_INSTRUCTION') AND "etudiantEnCoursId" IS NOT DISTINCT FROM "etudiantId")
  OR
  ("statut" NOT IN ('BROUILLON', 'EN_INSTRUCTION') AND "etudiantEnCoursId" IS NULL)
);

-- Soumission : un brouillon n'a ni circuit ni date de soumission ; une demande
-- instruite, accordée ou refusée a les deux ; une demande annulée peut venir
-- de l'un ou de l'autre.
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_soumission_check" CHECK (
  ("statut" = 'BROUILLON' AND "instanceCircuitId" IS NULL AND "soumisLe" IS NULL)
  OR
  ("statut" IN ('EN_INSTRUCTION', 'ACCORDE', 'REFUSE') AND "instanceCircuitId" IS NOT NULL AND "soumisLe" IS NOT NULL)
  OR
  ("statut" = 'ANNULE' AND ("instanceCircuitId" IS NULL) = ("soumisLe" IS NULL))
);

-- Décision datée et attribuée exactement pour un congé accordé ou refusé ;
-- un refus est toujours motivé.
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_decision_check" CHECK (
  ("statut" IN ('ACCORDE', 'REFUSE') AND "decideLe" IS NOT NULL AND "decideParId" IS NOT NULL
    AND ("statut" = 'ACCORDE' OR "commentaireDecision" IS NOT NULL))
  OR
  ("statut" NOT IN ('ACCORDE', 'REFUSE') AND "decideLe" IS NULL AND "decideParId" IS NULL
    AND "commentaireDecision" IS NULL)
);

-- Annulation datée, attribuée et motivée exactement pour une demande annulée.
ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_annulation_check" CHECK (
  ("statut" = 'ANNULE' AND "annuleLe" IS NOT NULL AND "annuleParId" IS NOT NULL AND "motifAnnulation" IS NOT NULL)
  OR
  ("statut" <> 'ANNULE' AND "annuleLe" IS NULL AND "annuleParId" IS NULL AND "motifAnnulation" IS NULL)
);

ALTER TABLE "CongeAcademique" ADD CONSTRAINT "CongeAcademique_version_check" CHECK ("version" >= 1);
