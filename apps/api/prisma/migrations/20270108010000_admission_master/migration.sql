-- CreateEnum
CREATE TYPE "StatutCandidature" AS ENUM ('DEPOSEE', 'RECEVABLE', 'IRRECEVABLE', 'ADMISE', 'LISTE_ATTENTE', 'NON_ADMISE', 'RETIREE');

-- CreateEnum
CREATE TYPE "ActionCandidature" AS ENUM ('DEPOT', 'MODIFICATION', 'PIECE_RECUE', 'PIECE_RETIREE', 'RECEVABILITE', 'NOTES', 'DECISION', 'RETRAIT');

-- CreateTable
CREATE TABLE "CampagneAdmission" (
    "id" TEXT NOT NULL,
    "filiereId" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "places" INTEGER NOT NULL,
    "dateLimite" DATE NOT NULL,
    "fraisDossier" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CampagneAdmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceAdmission" (
    "id" TEXT NOT NULL,
    "campagneId" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "obligatoire" BOOLEAN NOT NULL DEFAULT true,
    "ordre" INTEGER NOT NULL,

    CONSTRAINT "PieceAdmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidatureMaster" (
    "id" TEXT NOT NULL,
    "campagneId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "dateNaissance" DATE NOT NULL,
    "telephone" TEXT NOT NULL,
    "email" TEXT,
    "diplome" TEXT NOT NULL,
    "etablissement" TEXT,
    "cleCandidat" TEXT,
    "fraisAcceptesLe" TIMESTAMP(3),
    "referencePaiement" TEXT,
    "statut" "StatutCandidature" NOT NULL DEFAULT 'DEPOSEE',
    "noteEcrit" DECIMAL(4,2),
    "noteOral" DECIMAL(4,2),
    "moyenne" DECIMAL(4,2),
    "motif" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidatureMaster_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceCandidature" (
    "id" TEXT NOT NULL,
    "candidatureId" TEXT NOT NULL,
    "pieceId" TEXT NOT NULL,
    "fichierId" TEXT,
    "recueParId" TEXT NOT NULL,
    "recueLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceCandidature_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalCandidature" (
    "id" TEXT NOT NULL,
    "candidatureId" TEXT NOT NULL,
    "action" "ActionCandidature" NOT NULL,
    "statut" "StatutCandidature" NOT NULL,
    "motif" TEXT,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalCandidature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CampagneAdmission_anneeId_idx" ON "CampagneAdmission"("anneeId");

-- CreateIndex
CREATE UNIQUE INDEX "CampagneAdmission_filiereId_anneeId_key" ON "CampagneAdmission"("filiereId", "anneeId");

-- CreateIndex
CREATE INDEX "PieceAdmission_campagneId_ordre_idx" ON "PieceAdmission"("campagneId", "ordre");

-- CreateIndex
CREATE INDEX "CandidatureMaster_campagneId_statut_idx" ON "CandidatureMaster"("campagneId", "statut");

-- CreateIndex
CREATE UNIQUE INDEX "CandidatureMaster_campagneId_cleCandidat_key" ON "CandidatureMaster"("campagneId", "cleCandidat");

-- CreateIndex
CREATE UNIQUE INDEX "PieceCandidature_fichierId_key" ON "PieceCandidature"("fichierId");

-- CreateIndex
CREATE UNIQUE INDEX "PieceCandidature_candidatureId_pieceId_key" ON "PieceCandidature"("candidatureId", "pieceId");

-- CreateIndex
CREATE INDEX "JournalCandidature_candidatureId_createdAt_idx" ON "JournalCandidature"("candidatureId", "createdAt");

-- AddForeignKey
ALTER TABLE "CampagneAdmission" ADD CONSTRAINT "CampagneAdmission_filiereId_fkey" FOREIGN KEY ("filiereId") REFERENCES "Filiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampagneAdmission" ADD CONSTRAINT "CampagneAdmission_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeUniversitaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceAdmission" ADD CONSTRAINT "PieceAdmission_campagneId_fkey" FOREIGN KEY ("campagneId") REFERENCES "CampagneAdmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidatureMaster" ADD CONSTRAINT "CandidatureMaster_campagneId_fkey" FOREIGN KEY ("campagneId") REFERENCES "CampagneAdmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceCandidature" ADD CONSTRAINT "PieceCandidature_candidatureId_fkey" FOREIGN KEY ("candidatureId") REFERENCES "CandidatureMaster"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceCandidature" ADD CONSTRAINT "PieceCandidature_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "PieceAdmission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceCandidature" ADD CONSTRAINT "PieceCandidature_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceCandidature" ADD CONSTRAINT "PieceCandidature_recueParId_fkey" FOREIGN KEY ("recueParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalCandidature" ADD CONSTRAINT "JournalCandidature_candidatureId_fkey" FOREIGN KEY ("candidatureId") REFERENCES "CandidatureMaster"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalCandidature" ADD CONSTRAINT "JournalCandidature_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes CHECK (hors du schéma Prisma)
ALTER TABLE "CampagneAdmission"
  ADD CONSTRAINT "CampagneAdmission_places_check" CHECK ("places" > 0),
  ADD CONSTRAINT "CampagneAdmission_frais_check" CHECK ("fraisDossier" IS NULL OR "fraisDossier" > 0);

ALTER TABLE "CandidatureMaster"
  ADD CONSTRAINT "CandidatureMaster_notes_check" CHECK (
    ("noteEcrit" IS NULL OR "noteEcrit" BETWEEN 0 AND 10)
    AND ("noteOral" IS NULL OR "noteOral" BETWEEN 0 AND 10)
    AND ("moyenne" IS NULL) = ("noteEcrit" IS NULL OR "noteOral" IS NULL)
  ),
  ADD CONSTRAINT "CandidatureMaster_admission_check" CHECK (
    "statut" NOT IN ('ADMISE', 'LISTE_ATTENTE') OR "moyenne" IS NOT NULL
  ),
  ADD CONSTRAINT "CandidatureMaster_cle_check" CHECK (("statut" = 'RETIREE') = ("cleCandidat" IS NULL));
