-- Pièces requises du dossier d'inscription (chantier S-03).
--
-- « PieceRequise » : référentiel paramétrable des pièces exigées par type de
-- dossier (première inscription ou réinscription), éventuellement propre à une
-- filière. La liste initiale (notes de la Scolarité n° 24/016 et n° 24/017 du
-- 12/10/2024) est créée par le seed, pas par cette migration.
--
-- « PieceDossier » : constat, par la Scolarité, de la remise d'une pièce pour
-- un dossier, avec le scan déposé via le stockage (B-04) quand il est exigé.
-- Un constat n'est jamais supprimé : il est retiré (motif, auteur, date). Les
-- colonnes « …EnVigueurId » recopient dossier et pièce tant que le constat
-- n'est pas retiré, et passent à NULL au retrait : l'index unique sur ce
-- couple garantit un seul constat en vigueur par pièce et par dossier.

-- CreateEnum
CREATE TYPE "TypeDossierInscription" AS ENUM ('INSCRIPTION', 'REINSCRIPTION');

-- AlterTable
ALTER TABLE "DossierInscription" ADD COLUMN     "typeDossier" "TypeDossierInscription" NOT NULL DEFAULT 'INSCRIPTION';

-- CreateTable
CREATE TABLE "PieceRequise" (
    "id" TEXT NOT NULL,
    "typeDossier" "TypeDossierInscription" NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "description" TEXT,
    "obligatoire" BOOLEAN NOT NULL DEFAULT true,
    "fichierExige" BOOLEAN NOT NULL DEFAULT false,
    "nombreExemplaires" INTEGER NOT NULL DEFAULT 1,
    "filiereId" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PieceRequise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceDossier" (
    "id" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "pieceRequiseId" TEXT NOT NULL,
    "fichierId" TEXT,
    "observation" TEXT,
    "constateParId" TEXT NOT NULL,
    "constateLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retireLe" TIMESTAMP(3),
    "retireParId" TEXT,
    "motifRetrait" TEXT,
    "dossierEnVigueurId" TEXT,
    "pieceEnVigueurId" TEXT,

    CONSTRAINT "PieceDossier_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PieceRequise_typeDossier_actif_idx" ON "PieceRequise"("typeDossier", "actif");

-- CreateIndex
CREATE UNIQUE INDEX "PieceRequise_typeDossier_code_key" ON "PieceRequise"("typeDossier", "code");

-- CreateIndex
CREATE UNIQUE INDEX "PieceDossier_fichierId_key" ON "PieceDossier"("fichierId");

-- CreateIndex
CREATE INDEX "PieceDossier_dossierId_constateLe_idx" ON "PieceDossier"("dossierId", "constateLe");

-- CreateIndex
CREATE UNIQUE INDEX "PieceDossier_dossierEnVigueurId_pieceEnVigueurId_key" ON "PieceDossier"("dossierEnVigueurId", "pieceEnVigueurId");

-- AddForeignKey
ALTER TABLE "PieceRequise" ADD CONSTRAINT "PieceRequise_filiereId_fkey" FOREIGN KEY ("filiereId") REFERENCES "Filiere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDossier" ADD CONSTRAINT "PieceDossier_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "DossierInscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDossier" ADD CONSTRAINT "PieceDossier_pieceRequiseId_fkey" FOREIGN KEY ("pieceRequiseId") REFERENCES "PieceRequise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDossier" ADD CONSTRAINT "PieceDossier_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDossier" ADD CONSTRAINT "PieceDossier_constateParId_fkey" FOREIGN KEY ("constateParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDossier" ADD CONSTRAINT "PieceDossier_retireParId_fkey" FOREIGN KEY ("retireParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reprise des dossiers existants : un dossier est une réinscription quand
-- l'étudiant a déjà un dossier inscrit créé avant lui.
UPDATE "DossierInscription" d
SET "typeDossier" = 'REINSCRIPTION'
WHERE EXISTS (
    SELECT 1 FROM "DossierInscription" p
    WHERE p."etudiantId" = d."etudiantId"
      AND p."id" <> d."id"
      AND p."statutDossier" = 'INSCRIT'
      AND p."createdAt" < d."createdAt"
);

-- Contraintes de cohérence (hors schéma Prisma). « IS NOT DISTINCT FROM » et
-- non « = » : une comparaison avec NULL vaut NULL, ce qu'un CHECK accepte.
ALTER TABLE "PieceRequise" ADD CONSTRAINT "PieceRequise_nombreExemplaires_check"
    CHECK ("nombreExemplaires" >= 1);

ALTER TABLE "PieceDossier" ADD CONSTRAINT "PieceDossier_retrait_check"
    CHECK (
        ("retireLe" IS NULL AND "retireParId" IS NULL AND "motifRetrait" IS NULL)
        OR ("retireLe" IS NOT NULL AND "retireParId" IS NOT NULL AND "motifRetrait" IS NOT NULL)
    );

ALTER TABLE "PieceDossier" ADD CONSTRAINT "PieceDossier_en_vigueur_check"
    CHECK (
        ("retireLe" IS NULL
            AND "dossierEnVigueurId" IS NOT DISTINCT FROM "dossierId"
            AND "pieceEnVigueurId" IS NOT DISTINCT FROM "pieceRequiseId")
        OR ("retireLe" IS NOT NULL
            AND "dossierEnVigueurId" IS NULL
            AND "pieceEnVigueurId" IS NULL)
    );
