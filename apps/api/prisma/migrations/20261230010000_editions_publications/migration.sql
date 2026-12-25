-- CreateEnum
CREATE TYPE "TypePublication" AS ENUM ('OUVRAGE', 'NUMERO_REVUE', 'AUTRE');

-- CreateEnum
CREATE TYPE "StatutPublication" AS ENUM ('DEPOSEE', 'EN_LECTURE', 'A_REVISER', 'ACCEPTEE', 'PUBLIEE', 'REJETEE', 'RETIREE');

-- CreateEnum
CREATE TYPE "SensAvisLecture" AS ENUM ('FAVORABLE', 'A_REVISER', 'DEFAVORABLE');

-- CreateEnum
CREATE TYPE "TypePiecePublication" AS ENUM ('MANUSCRIT', 'RAPPORT_LECTURE', 'VERSION_FINALE');

-- CreateTable
CREATE TABLE "Publication" (
    "id" TEXT NOT NULL,
    "type" "TypePublication" NOT NULL,
    "titre" TEXT NOT NULL,
    "auteurs" TEXT[],
    "resume" TEXT,
    "revue" TEXT,
    "numeroRevue" TEXT,
    "statut" "StatutPublication" NOT NULL DEFAULT 'DEPOSEE',
    "tour" INTEGER NOT NULL DEFAULT 1,
    "dateDecision" DATE,
    "motifDecision" TEXT,
    "isbn" TEXT,
    "isbnAttribueLe" TIMESTAMP(3),
    "datePublication" DATE,
    "codeArchive" TEXT,
    "depotBibliothequeLe" DATE,
    "exemplairesBibliotheque" INTEGER,
    "motifRetrait" TEXT,
    "enregistreeParId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Publication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AvisLecture" (
    "id" TEXT NOT NULL,
    "publicationId" TEXT NOT NULL,
    "tour" INTEGER NOT NULL,
    "lecteur" TEXT NOT NULL,
    "sens" "SensAvisLecture" NOT NULL,
    "commentaire" TEXT,
    "saisiParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AvisLecture_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PiecePublication" (
    "id" TEXT NOT NULL,
    "publicationId" TEXT NOT NULL,
    "fichierId" TEXT NOT NULL,
    "type" "TypePiecePublication" NOT NULL,
    "tour" INTEGER NOT NULL,
    "ajouteeParId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PiecePublication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Publication_isbn_key" ON "Publication"("isbn");

-- CreateIndex
CREATE UNIQUE INDEX "Publication_codeArchive_key" ON "Publication"("codeArchive");

-- CreateIndex
CREATE INDEX "Publication_statut_createdAt_idx" ON "Publication"("statut", "createdAt");

-- CreateIndex
CREATE INDEX "Publication_datePublication_idx" ON "Publication"("datePublication");

-- CreateIndex
CREATE UNIQUE INDEX "AvisLecture_publicationId_tour_lecteur_key" ON "AvisLecture"("publicationId", "tour", "lecteur");

-- CreateIndex
CREATE UNIQUE INDEX "PiecePublication_fichierId_key" ON "PiecePublication"("fichierId");

-- CreateIndex
CREATE INDEX "PiecePublication_publicationId_tour_type_idx" ON "PiecePublication"("publicationId", "tour", "type");

-- AddForeignKey
ALTER TABLE "Publication" ADD CONSTRAINT "Publication_enregistreeParId_fkey" FOREIGN KEY ("enregistreeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvisLecture" ADD CONSTRAINT "AvisLecture_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AvisLecture" ADD CONSTRAINT "AvisLecture_saisiParId_fkey" FOREIGN KEY ("saisiParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PiecePublication" ADD CONSTRAINT "PiecePublication_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "Publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PiecePublication" ADD CONSTRAINT "PiecePublication_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PiecePublication" ADD CONSTRAINT "PiecePublication_ajouteeParId_fkey" FOREIGN KEY ("ajouteeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

