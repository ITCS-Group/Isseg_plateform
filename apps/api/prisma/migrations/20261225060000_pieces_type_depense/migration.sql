-- Pièces par type de dépense (chantier F-03).
--
-- Référentiel des types de dépense et des pièces exigées par type, tenu par la
-- DAF et le contrôle financier (rôles configurables). Créé VIDE : il se
-- remplit avec le document de référence du contrôle financier ; aucune donnée
-- n'est insérée ici.
--
-- Compatibilité : les colonnes ajoutées à "EngagementDepense"
-- ("typeDepenseId") et à "PieceDepense" ("pieceExigeeId") sont facultatives.
-- Les dossiers et les pièces antérieurs restent valides sans type ni
-- rattachement, et se transmettent comme avant.

-- AlterTable
ALTER TABLE "EngagementDepense" ADD COLUMN     "typeDepenseId" TEXT;

-- AlterTable
ALTER TABLE "PieceDepense" ADD COLUMN     "pieceExigeeId" TEXT;

-- CreateTable
CREATE TABLE "TypeDepense" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "description" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TypeDepense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceExigeeDepense" (
    "id" TEXT NOT NULL,
    "typeDepenseId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "description" TEXT,
    "obligatoire" BOOLEAN NOT NULL DEFAULT true,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PieceExigeeDepense_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TypeDepense_code_key" ON "TypeDepense"("code");

-- CreateIndex
CREATE INDEX "TypeDepense_actif_ordre_idx" ON "TypeDepense"("actif", "ordre");

-- CreateIndex
CREATE INDEX "PieceExigeeDepense_typeDepenseId_actif_ordre_idx" ON "PieceExigeeDepense"("typeDepenseId", "actif", "ordre");

-- CreateIndex
CREATE UNIQUE INDEX "PieceExigeeDepense_typeDepenseId_code_key" ON "PieceExigeeDepense"("typeDepenseId", "code");

-- CreateIndex
CREATE INDEX "EngagementDepense_typeDepenseId_idx" ON "EngagementDepense"("typeDepenseId");

-- CreateIndex
CREATE INDEX "PieceDepense_engagementId_pieceExigeeId_idx" ON "PieceDepense"("engagementId", "pieceExigeeId");

-- AddForeignKey
ALTER TABLE "EngagementDepense" ADD CONSTRAINT "EngagementDepense_typeDepenseId_fkey" FOREIGN KEY ("typeDepenseId") REFERENCES "TypeDepense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceDepense" ADD CONSTRAINT "PieceDepense_pieceExigeeId_fkey" FOREIGN KEY ("pieceExigeeId") REFERENCES "PieceExigeeDepense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceExigeeDepense" ADD CONSTRAINT "PieceExigeeDepense_typeDepenseId_fkey" FOREIGN KEY ("typeDepenseId") REFERENCES "TypeDepense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes de cohérence (hors schéma Prisma) : codes stables au même
-- format que la validation de l'API, libellés non vides, ordre positif.
ALTER TABLE "TypeDepense" ADD CONSTRAINT "TypeDepense_valeurs_check" CHECK (
  "code" ~ '^[A-Z][A-Z0-9_]{0,49}$'
  AND btrim("libelle") <> ''
  AND "ordre" >= 0
);

ALTER TABLE "PieceExigeeDepense" ADD CONSTRAINT "PieceExigeeDepense_valeurs_check" CHECK (
  "code" ~ '^[A-Z][A-Z0-9_]{0,49}$'
  AND btrim("libelle") <> ''
  AND "ordre" >= 0
);
