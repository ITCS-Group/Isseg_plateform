-- Calcul des résultats annuels (chantier N-07).
--
-- Aucune règle de calcul n'est sourcée (décision D-03 de l'ISSEG) : la
-- pondération des types d'épreuve, l'arrondi, le seuil de validation d'un
-- cours, les mentions et la prise en compte du rattrapage sont saisis par la
-- DGA Études, par filière et par année universitaire
-- ("ParametresCalculResultats"). Le coefficient et les crédits de chaque
-- cours d'une classe sont saisis dans "MaquetteCoursClasse". Migration
-- additive, sans perte.

-- CreateEnum
CREATE TYPE "RegleRattrapage" AS ENUM ('REMPLACE_MOYENNE_COURS', 'REMPLACE_EXAMEN', 'MEILLEURE_MOYENNE');

-- CreateEnum
CREATE TYPE "ModeArrondi" AS ENUM ('DEMI_SUPERIEUR', 'DEMI_PAIR', 'TRONCATURE');

-- CreateEnum
CREATE TYPE "TraitementNoteManquante" AS ENUM ('COURS_INCOMPLET', 'NOTE_ZERO');

-- CreateTable
CREATE TABLE "ParametresCalculResultats" (
    "id" TEXT NOT NULL,
    "filiereId" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "poidsCC" DECIMAL(6,3) NOT NULL,
    "poidsTP" DECIMAL(6,3) NOT NULL,
    "poidsExamen" DECIMAL(6,3) NOT NULL,
    "decimalesArrondi" INTEGER NOT NULL,
    "modeArrondi" "ModeArrondi" NOT NULL,
    "seuilValidationCours" DECIMAL(6,3) NOT NULL,
    "regleRattrapage" "RegleRattrapage" NOT NULL,
    "noteManquante" "TraitementNoteManquante" NOT NULL,
    "mentions" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParametresCalculResultats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaquetteCoursClasse" (
    "id" TEXT NOT NULL,
    "coursClasseId" TEXT NOT NULL,
    "coefficient" DECIMAL(6,3) NOT NULL,
    "credits" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaquetteCoursClasse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ParametresCalculResultats_anneeId_idx" ON "ParametresCalculResultats"("anneeId");

-- CreateIndex
CREATE UNIQUE INDEX "ParametresCalculResultats_filiereId_anneeId_key" ON "ParametresCalculResultats"("filiereId", "anneeId");

-- CreateIndex
CREATE UNIQUE INDEX "MaquetteCoursClasse_coursClasseId_key" ON "MaquetteCoursClasse"("coursClasseId");

-- AddForeignKey
ALTER TABLE "ParametresCalculResultats" ADD CONSTRAINT "ParametresCalculResultats_filiereId_fkey" FOREIGN KEY ("filiereId") REFERENCES "Filiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParametresCalculResultats" ADD CONSTRAINT "ParametresCalculResultats_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeUniversitaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaquetteCoursClasse" ADD CONSTRAINT "MaquetteCoursClasse_coursClasseId_fkey" FOREIGN KEY ("coursClasseId") REFERENCES "CoursClasse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes de cohérence (ajoutées à la main : Prisma ne sait pas les
-- exprimer).
ALTER TABLE "ParametresCalculResultats"
  ADD CONSTRAINT "ParametresCalculResultats_poids_check"
    CHECK ("poidsCC" >= 0 AND "poidsTP" >= 0 AND "poidsExamen" >= 0
           AND "poidsCC" + "poidsTP" + "poidsExamen" > 0),
  ADD CONSTRAINT "ParametresCalculResultats_decimales_check"
    CHECK ("decimalesArrondi" BETWEEN 0 AND 3),
  ADD CONSTRAINT "ParametresCalculResultats_seuil_check"
    CHECK ("seuilValidationCours" >= 0),
  ADD CONSTRAINT "ParametresCalculResultats_mentions_check"
    CHECK (jsonb_typeof("mentions") = 'array');

ALTER TABLE "MaquetteCoursClasse"
  ADD CONSTRAINT "MaquetteCoursClasse_coefficient_check" CHECK ("coefficient" > 0),
  ADD CONSTRAINT "MaquetteCoursClasse_credits_check" CHECK ("credits" >= 0);
