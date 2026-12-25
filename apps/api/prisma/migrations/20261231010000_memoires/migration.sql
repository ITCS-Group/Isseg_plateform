-- CreateEnum
CREATE TYPE "StatutMemoire" AS ENUM ('PROPOSE', 'VALIDE', 'DEPOSE', 'AUTORISE', 'PROGRAMME', 'SOUTENU', 'REFUSE', 'ABANDONNE');

-- CreateEnum
CREATE TYPE "TypePieceMemoire" AS ENUM ('MANUSCRIT', 'PROCES_VERBAL');

-- CreateEnum
CREATE TYPE "QualiteJury" AS ENUM ('PRESIDENT', 'RAPPORTEUR', 'EXAMINATEUR', 'ENCADRANT');

-- CreateEnum
CREATE TYPE "ActionMemoire" AS ENUM ('PROPOSITION', 'MODIFICATION', 'VALIDATION_SUJET', 'REFUS_SUJET', 'CHANGEMENT_ENCADREMENT', 'DEPOT', 'AVIS_FAVORABLE', 'CORRECTIONS_DEMANDEES', 'PROGRAMMATION', 'ADMISSION', 'AJOURNEMENT', 'ABANDON');

-- AlterEnum
ALTER TYPE "CategorieNotification" ADD VALUE 'MEMOIRE';

-- CreateTable
CREATE TABLE "Memoire" (
    "id" TEXT NOT NULL,
    "etudiantId" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "filiereId" TEXT NOT NULL,
    "sujet" TEXT NOT NULL,
    "sujetNormalise" TEXT NOT NULL,
    "cleSujet" TEXT,
    "cleEtudiant" TEXT,
    "problematique" TEXT,
    "encadrantSouhaite" TEXT,
    "encadrantId" TEXT,
    "coEncadrant" TEXT,
    "statut" "StatutMemoire" NOT NULL DEFAULT 'PROPOSE',
    "tour" INTEGER NOT NULL DEFAULT 1,
    "seance" INTEGER NOT NULL DEFAULT 0,
    "dateSoutenance" TIMESTAMP(3),
    "lieuSoutenance" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Memoire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MembreJuryMemoire" (
    "id" TEXT NOT NULL,
    "memoireId" TEXT NOT NULL,
    "seance" INTEGER NOT NULL,
    "qualite" "QualiteJury" NOT NULL,
    "personnelId" TEXT,
    "nomExterne" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MembreJuryMemoire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceMemoire" (
    "id" TEXT NOT NULL,
    "memoireId" TEXT NOT NULL,
    "fichierId" TEXT NOT NULL,
    "type" "TypePieceMemoire" NOT NULL,
    "tour" INTEGER NOT NULL,
    "ajouteeParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceMemoire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalMemoire" (
    "id" TEXT NOT NULL,
    "memoireId" TEXT NOT NULL,
    "action" "ActionMemoire" NOT NULL,
    "statut" "StatutMemoire" NOT NULL,
    "tour" INTEGER NOT NULL,
    "motif" TEXT,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalMemoire_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Memoire_cleSujet_key" ON "Memoire"("cleSujet");

-- CreateIndex
CREATE UNIQUE INDEX "Memoire_cleEtudiant_key" ON "Memoire"("cleEtudiant");

-- CreateIndex
CREATE INDEX "Memoire_etudiantId_idx" ON "Memoire"("etudiantId");

-- CreateIndex
CREATE INDEX "Memoire_encadrantId_idx" ON "Memoire"("encadrantId");

-- CreateIndex
CREATE INDEX "Memoire_statut_createdAt_idx" ON "Memoire"("statut", "createdAt");

-- CreateIndex
CREATE INDEX "Memoire_anneeId_filiereId_idx" ON "Memoire"("anneeId", "filiereId");

-- CreateIndex
CREATE INDEX "MembreJuryMemoire_personnelId_idx" ON "MembreJuryMemoire"("personnelId");

-- CreateIndex
CREATE UNIQUE INDEX "MembreJuryMemoire_memoireId_seance_personnelId_key" ON "MembreJuryMemoire"("memoireId", "seance", "personnelId");

-- CreateIndex
CREATE UNIQUE INDEX "PieceMemoire_fichierId_key" ON "PieceMemoire"("fichierId");

-- CreateIndex
CREATE INDEX "PieceMemoire_memoireId_idx" ON "PieceMemoire"("memoireId");

-- CreateIndex
CREATE INDEX "JournalMemoire_memoireId_createdAt_idx" ON "JournalMemoire"("memoireId", "createdAt");

-- AddForeignKey
ALTER TABLE "Memoire" ADD CONSTRAINT "Memoire_etudiantId_fkey" FOREIGN KEY ("etudiantId") REFERENCES "Etudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Memoire" ADD CONSTRAINT "Memoire_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeUniversitaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Memoire" ADD CONSTRAINT "Memoire_filiereId_fkey" FOREIGN KEY ("filiereId") REFERENCES "Filiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Memoire" ADD CONSTRAINT "Memoire_encadrantId_fkey" FOREIGN KEY ("encadrantId") REFERENCES "Personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembreJuryMemoire" ADD CONSTRAINT "MembreJuryMemoire_memoireId_fkey" FOREIGN KEY ("memoireId") REFERENCES "Memoire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MembreJuryMemoire" ADD CONSTRAINT "MembreJuryMemoire_personnelId_fkey" FOREIGN KEY ("personnelId") REFERENCES "Personnel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceMemoire" ADD CONSTRAINT "PieceMemoire_memoireId_fkey" FOREIGN KEY ("memoireId") REFERENCES "Memoire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceMemoire" ADD CONSTRAINT "PieceMemoire_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceMemoire" ADD CONSTRAINT "PieceMemoire_ajouteeParId_fkey" FOREIGN KEY ("ajouteeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalMemoire" ADD CONSTRAINT "JournalMemoire_memoireId_fkey" FOREIGN KEY ("memoireId") REFERENCES "Memoire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalMemoire" ADD CONSTRAINT "JournalMemoire_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

