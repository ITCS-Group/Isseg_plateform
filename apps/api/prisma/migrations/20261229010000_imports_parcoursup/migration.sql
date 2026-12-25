-- CreateEnum
CREATE TYPE "StatutImportParcoursup" AS ENUM ('A_VALIDER', 'EN_COURS', 'TERMINE', 'ABANDONNE');

-- CreateEnum
CREATE TYPE "StatutLigneParcoursup" AS ENUM ('A_CREER', 'A_RATTACHER', 'DOUBLON', 'REJETEE', 'ECARTEE', 'IMPORTEE');

-- CreateTable
CREATE TABLE "ImportParcoursup" (
    "id" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "classeParDefautId" TEXT,
    "nomFichier" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "statut" "StatutImportParcoursup" NOT NULL DEFAULT 'A_VALIDER',
    "nombreLignes" INTEGER NOT NULL,
    "colonnesReconnues" JSONB NOT NULL,
    "colonnesIgnorees" TEXT[],
    "cleEnCours" TEXT,
    "importeParId" TEXT NOT NULL,
    "valideParId" TEXT,
    "valideLe" TIMESTAMP(3),
    "termineLe" TIMESTAMP(3),
    "abandonneParId" TEXT,
    "abandonneLe" TIMESTAMP(3),
    "motifAbandon" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportParcoursup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LigneImportParcoursup" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "statut" "StatutLigneParcoursup" NOT NULL,
    "ine" TEXT,
    "nom" TEXT,
    "prenom" TEXT,
    "email" TEXT,
    "dateNaissance" TEXT,
    "telephone" TEXT,
    "codeClasse" TEXT,
    "classeId" TEXT,
    "motifs" TEXT[],
    "etudiantId" TEXT,
    "dossierId" TEXT,
    "traiteeLe" TIMESTAMP(3),

    CONSTRAINT "LigneImportParcoursup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ImportParcoursup_cleEnCours_key" ON "ImportParcoursup"("cleEnCours");

-- CreateIndex
CREATE INDEX "ImportParcoursup_createdAt_idx" ON "ImportParcoursup"("createdAt");

-- CreateIndex
CREATE INDEX "LigneImportParcoursup_importId_statut_numero_idx" ON "LigneImportParcoursup"("importId", "statut", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "LigneImportParcoursup_importId_numero_key" ON "LigneImportParcoursup"("importId", "numero");

-- AddForeignKey
ALTER TABLE "ImportParcoursup" ADD CONSTRAINT "ImportParcoursup_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeUniversitaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportParcoursup" ADD CONSTRAINT "ImportParcoursup_classeParDefautId_fkey" FOREIGN KEY ("classeParDefautId") REFERENCES "Classe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportParcoursup" ADD CONSTRAINT "ImportParcoursup_importeParId_fkey" FOREIGN KEY ("importeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportParcoursup" ADD CONSTRAINT "ImportParcoursup_valideParId_fkey" FOREIGN KEY ("valideParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportParcoursup" ADD CONSTRAINT "ImportParcoursup_abandonneParId_fkey" FOREIGN KEY ("abandonneParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneImportParcoursup" ADD CONSTRAINT "LigneImportParcoursup_importId_fkey" FOREIGN KEY ("importId") REFERENCES "ImportParcoursup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LigneImportParcoursup" ADD CONSTRAINT "LigneImportParcoursup_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

