-- Authentification des diplômes (chantier S-08) : demandes de tiers,
-- comparaison avec le diplôme délivré, conclusion et journal. Tables nouvelles
-- uniquement, aucune donnée existante modifiée.

-- CreateEnum
CREATE TYPE "StatutAuthentification" AS ENUM ('DEPOSEE', 'CONCLUE', 'SANS_SUITE');

-- CreateEnum
CREATE TYPE "ResultatAuthentification" AS ENUM ('AUTHENTIQUE', 'FAUX', 'FALSIFIE', 'DENATURE');

-- CreateEnum
CREATE TYPE "ActionAuthentificationDiplome" AS ENUM ('DEPOT', 'SCAN', 'CONCLUSION', 'CLASSEMENT');

-- CreateTable
CREATE TABLE "DemandeAuthentification" (
    "id" TEXT NOT NULL,
    "demandeur" TEXT NOT NULL,
    "contactDemandeur" TEXT,
    "referenceDemande" TEXT,
    "numero" TEXT,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "dateNaissance" DATE,
    "intitule" TEXT NOT NULL,
    "mention" TEXT,
    "anneeUniversitaire" TEXT,
    "fichierId" TEXT,
    "statut" "StatutAuthentification" NOT NULL DEFAULT 'DEPOSEE',
    "resultat" "ResultatAuthentification",
    "diplomeId" TEXT,
    "referenceArchive" TEXT,
    "comparaison" JSONB,
    "motif" TEXT,
    "closeLe" TIMESTAMP(3),
    "closeParId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DemandeAuthentification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalAuthentification" (
    "id" TEXT NOT NULL,
    "demandeId" TEXT NOT NULL,
    "action" "ActionAuthentificationDiplome" NOT NULL,
    "motif" TEXT,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalAuthentification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DemandeAuthentification_fichierId_key" ON "DemandeAuthentification"("fichierId");

-- CreateIndex
CREATE INDEX "DemandeAuthentification_statut_createdAt_idx" ON "DemandeAuthentification"("statut", "createdAt");

-- CreateIndex
CREATE INDEX "DemandeAuthentification_diplomeId_idx" ON "DemandeAuthentification"("diplomeId");

-- CreateIndex
CREATE INDEX "JournalAuthentification_demandeId_createdAt_idx" ON "JournalAuthentification"("demandeId", "createdAt");

-- AddForeignKey
ALTER TABLE "DemandeAuthentification" ADD CONSTRAINT "DemandeAuthentification_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeAuthentification" ADD CONSTRAINT "DemandeAuthentification_diplomeId_fkey" FOREIGN KEY ("diplomeId") REFERENCES "Diplome"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeAuthentification" ADD CONSTRAINT "DemandeAuthentification_closeParId_fkey" FOREIGN KEY ("closeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAuthentification" ADD CONSTRAINT "JournalAuthentification_demandeId_fkey" FOREIGN KEY ("demandeId") REFERENCES "DemandeAuthentification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalAuthentification" ADD CONSTRAINT "JournalAuthentification_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contraintes CHECK (non exprimables dans le schéma Prisma)

-- Clôture cohérente avec le statut : une conclusion a un résultat, un
-- classement sans suite n'en a pas mais il est motivé.
ALTER TABLE "DemandeAuthentification" ADD CONSTRAINT "DemandeAuthentification_statut_check" CHECK (
  CASE "statut"
    WHEN 'DEPOSEE' THEN "resultat" IS NULL AND "motif" IS NULL AND "closeLe" IS NULL AND "closeParId" IS NULL
    WHEN 'CONCLUE' THEN "resultat" IS NOT NULL AND "closeLe" IS NOT NULL AND "closeParId" IS NOT NULL
      AND ("motif" IS NOT NULL OR "resultat" = 'AUTHENTIQUE')
    WHEN 'SANS_SUITE' THEN "resultat" IS NULL AND "motif" IS NOT NULL AND "closeLe" IS NOT NULL
      AND "closeParId" IS NOT NULL
  END
);

-- Diplôme d'origine : jamais deux ; exactement un pour tout résultat autre que
-- « faux » ; aucun sans conclusion.
ALTER TABLE "DemandeAuthentification" ADD CONSTRAINT "DemandeAuthentification_origine_check" CHECK (
  num_nonnulls("diplomeId", "referenceArchive") <= 1
  AND ("resultat" IS NOT NULL OR num_nonnulls("diplomeId", "referenceArchive") = 0)
  AND ("resultat" IS NULL OR "resultat" = 'FAUX' OR num_nonnulls("diplomeId", "referenceArchive") = 1)
);

-- Comparaison figée si, et seulement si, un diplôme de la plateforme est retenu.
ALTER TABLE "DemandeAuthentification" ADD CONSTRAINT "DemandeAuthentification_comparaison_check" CHECK (
  ("comparaison" IS NULL) = ("diplomeId" IS NULL)
);

ALTER TABLE "DemandeAuthentification" ADD CONSTRAINT "DemandeAuthentification_version_check" CHECK ("version" >= 1);
