-- Emploi du temps (première version) : dates des semestres, semaine type et
-- séances annulées ou déplacées. Migration additive : aucune donnée existante
-- n'est modifiée.

-- CreateEnum
CREATE TYPE "TypeExceptionSeance" AS ENUM ('ANNULEE', 'DEPLACEE');

-- AlterEnum
ALTER TYPE "CategorieNotification" ADD VALUE 'EMPLOI_DU_TEMPS';

-- CreateTable
CREATE TABLE "SemestreAcademique" (
    "id" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SemestreAcademique_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreneauCours" (
    "id" TEXT NOT NULL,
    "semestreId" TEXT NOT NULL,
    "coursClasseId" TEXT NOT NULL,
    "localId" TEXT,
    "jour" INTEGER NOT NULL,
    "debut" INTEGER NOT NULL,
    "fin" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreneauCours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExceptionSeance" (
    "id" TEXT NOT NULL,
    "creneauId" TEXT NOT NULL,
    "dateOrigine" DATE NOT NULL,
    "type" "TypeExceptionSeance" NOT NULL,
    "motif" TEXT NOT NULL,
    "nouvelleDate" DATE,
    "nouveauDebut" INTEGER,
    "nouvelleFin" INTEGER,
    "localId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExceptionSeance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SemestreAcademique_dateDebut_idx" ON "SemestreAcademique"("dateDebut");

-- CreateIndex
CREATE UNIQUE INDEX "SemestreAcademique_anneeId_numero_key" ON "SemestreAcademique"("anneeId", "numero");

-- CreateIndex
CREATE INDEX "CreneauCours_semestreId_jour_idx" ON "CreneauCours"("semestreId", "jour");

-- CreateIndex
CREATE INDEX "CreneauCours_coursClasseId_idx" ON "CreneauCours"("coursClasseId");

-- CreateIndex
CREATE INDEX "CreneauCours_localId_idx" ON "CreneauCours"("localId");

-- CreateIndex
CREATE INDEX "ExceptionSeance_nouvelleDate_idx" ON "ExceptionSeance"("nouvelleDate");

-- CreateIndex
CREATE INDEX "ExceptionSeance_localId_idx" ON "ExceptionSeance"("localId");

-- CreateIndex
CREATE UNIQUE INDEX "ExceptionSeance_creneauId_dateOrigine_key" ON "ExceptionSeance"("creneauId", "dateOrigine");

-- AddForeignKey
ALTER TABLE "SemestreAcademique" ADD CONSTRAINT "SemestreAcademique_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeUniversitaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreneauCours" ADD CONSTRAINT "CreneauCours_semestreId_fkey" FOREIGN KEY ("semestreId") REFERENCES "SemestreAcademique"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreneauCours" ADD CONSTRAINT "CreneauCours_coursClasseId_fkey" FOREIGN KEY ("coursClasseId") REFERENCES "CoursClasse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreneauCours" ADD CONSTRAINT "CreneauCours_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExceptionSeance" ADD CONSTRAINT "ExceptionSeance_creneauId_fkey" FOREIGN KEY ("creneauId") REFERENCES "CreneauCours"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExceptionSeance" ADD CONSTRAINT "ExceptionSeance_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes CHECK (hors du schéma Prisma)
ALTER TABLE "SemestreAcademique"
  ADD CONSTRAINT "SemestreAcademique_numero_check" CHECK ("numero" IN (1, 2)),
  ADD CONSTRAINT "SemestreAcademique_dates_check" CHECK ("dateDebut" < "dateFin");

ALTER TABLE "CreneauCours"
  ADD CONSTRAINT "CreneauCours_jour_check" CHECK ("jour" BETWEEN 1 AND 7),
  ADD CONSTRAINT "CreneauCours_heures_check" CHECK ("debut" >= 0 AND "debut" < "fin" AND "fin" < 1440);

-- Report complet pour une séance déplacée, absent pour une séance annulée.
ALTER TABLE "ExceptionSeance"
  ADD CONSTRAINT "ExceptionSeance_report_check" CHECK (
    ("type" = 'DEPLACEE' AND "nouvelleDate" IS NOT NULL AND "nouveauDebut" IS NOT NULL AND "nouvelleFin" IS NOT NULL
      AND "nouveauDebut" >= 0 AND "nouveauDebut" < "nouvelleFin" AND "nouvelleFin" < 1440)
    OR ("type" = 'ANNULEE' AND "nouvelleDate" IS NULL AND "nouveauDebut" IS NULL AND "nouvelleFin" IS NULL
      AND "localId" IS NULL)
  );
