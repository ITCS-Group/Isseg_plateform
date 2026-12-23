-- Chantier B-06 — Numérotation contrôlée et documents générés.
--
-- Migration additive, sans perte :
-- - « RegistreNumerotation » : suites de numéros par type de pièce ;
-- - « CompteurNumerotation » : dernier numéro par registre et année civile
--   (la séquence repart à 1 au 1er janvier) ;
-- - « DocumentGenere » : document numéroté, généré en PDF par le worker et
--   archivé par le stockage de fichiers (B-04).
-- Contraintes CHECK ajoutées à la main (Prisma ne les modélise pas) : forme
-- du code et du préfixe d'un registre, bornes de la séquence, cohérence du
-- statut d'un document avec son empreinte, son fichier et son motif d'échec.

-- CreateEnum
CREATE TYPE "StatutDocumentGenere" AS ENUM ('DEMANDE', 'GENERE', 'ECHEC');

-- CreateTable
CREATE TABLE "RegistreNumerotation" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "prefixe" TEXT NOT NULL,
    "chiffres" INTEGER NOT NULL DEFAULT 5,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegistreNumerotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompteurNumerotation" (
    "registreId" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "dernier" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompteurNumerotation_pkey" PRIMARY KEY ("registreId","annee")
);

-- CreateTable
CREATE TABLE "DocumentGenere" (
    "id" TEXT NOT NULL,
    "registreId" TEXT NOT NULL,
    "annee" INTEGER NOT NULL,
    "sequence" INTEGER NOT NULL,
    "numero" TEXT NOT NULL,
    "modele" TEXT NOT NULL,
    "entity" TEXT,
    "entityId" TEXT,
    "donnees" JSONB NOT NULL,
    "statut" "StatutDocumentGenere" NOT NULL DEFAULT 'DEMANDE',
    "jetonVerification" TEXT NOT NULL,
    "sha256" TEXT,
    "fichierId" TEXT,
    "demandeurId" TEXT NOT NULL,
    "motifEchec" TEXT,
    "demandeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "genereLe" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentGenere_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RegistreNumerotation_code_key" ON "RegistreNumerotation"("code");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentGenere_numero_key" ON "DocumentGenere"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentGenere_jetonVerification_key" ON "DocumentGenere"("jetonVerification");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentGenere_fichierId_key" ON "DocumentGenere"("fichierId");

-- CreateIndex
CREATE INDEX "DocumentGenere_entity_entityId_idx" ON "DocumentGenere"("entity", "entityId");

-- CreateIndex
CREATE INDEX "DocumentGenere_demandeurId_demandeLe_idx" ON "DocumentGenere"("demandeurId", "demandeLe");

-- CreateIndex
CREATE INDEX "DocumentGenere_statut_demandeLe_idx" ON "DocumentGenere"("statut", "demandeLe");

-- CreateIndex
CREATE UNIQUE INDEX "DocumentGenere_registreId_annee_sequence_key" ON "DocumentGenere"("registreId", "annee", "sequence");

-- AddForeignKey
ALTER TABLE "CompteurNumerotation" ADD CONSTRAINT "CompteurNumerotation_registreId_fkey" FOREIGN KEY ("registreId") REFERENCES "RegistreNumerotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentGenere" ADD CONSTRAINT "DocumentGenere_registreId_fkey" FOREIGN KEY ("registreId") REFERENCES "RegistreNumerotation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentGenere" ADD CONSTRAINT "DocumentGenere_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DocumentGenere" ADD CONSTRAINT "DocumentGenere_demandeurId_fkey" FOREIGN KEY ("demandeurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contraintes de cohérence (B-06)
ALTER TABLE "RegistreNumerotation" ADD CONSTRAINT "RegistreNumerotation_code_check"
    CHECK ("code" ~ '^[A-Z][A-Z0-9_]{1,39}$');
ALTER TABLE "RegistreNumerotation" ADD CONSTRAINT "RegistreNumerotation_prefixe_check"
    CHECK ("prefixe" ~ '^[A-Z0-9][A-Z0-9-]{0,19}$');
ALTER TABLE "RegistreNumerotation" ADD CONSTRAINT "RegistreNumerotation_chiffres_check"
    CHECK ("chiffres" BETWEEN 3 AND 9);
ALTER TABLE "CompteurNumerotation" ADD CONSTRAINT "CompteurNumerotation_dernier_check"
    CHECK ("dernier" >= 1);
ALTER TABLE "DocumentGenere" ADD CONSTRAINT "DocumentGenere_sequence_check"
    CHECK ("sequence" >= 1);
-- Un document généré porte son empreinte, son fichier et sa date ; un
-- document qui ne l'est pas n'en porte aucun.
ALTER TABLE "DocumentGenere" ADD CONSTRAINT "DocumentGenere_genere_coherent_check"
    CHECK (("statut" = 'GENERE') = ("sha256" IS NOT NULL AND "fichierId" IS NOT NULL AND "genereLe" IS NOT NULL));
-- Un échec est toujours motivé.
ALTER TABLE "DocumentGenere" ADD CONSTRAINT "DocumentGenere_echec_motive_check"
    CHECK ("statut" <> 'ECHEC' OR "motifEchec" IS NOT NULL);
