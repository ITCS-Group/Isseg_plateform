-- Documents officiels de la Scolarité (chantier S-05).
--
-- Demandes d'attestation (niveau, inscription, réinscription, orientation,
-- soutenance), de certificat de scolarité et de relevé de notes en extrait
-- annuel : conformité, paiement constaté (types payants), génération par le
-- socle des documents numérotés (B-06), délivrance tracée. Diplômes élaborés
-- par la Scolarité, signés par le chef de département puis par le directeur
-- général. Création seulement : aucune table existante n'est modifiée.

-- CreateEnum
CREATE TYPE "TypeDocumentOfficiel" AS ENUM ('ATTESTATION_NIVEAU', 'ATTESTATION_INSCRIPTION', 'ATTESTATION_REINSCRIPTION', 'ATTESTATION_ORIENTATION', 'ATTESTATION_SOUTENANCE', 'CERTIFICAT_SCOLARITE', 'RELEVE_EXTRAIT_ANNUEL');

-- CreateEnum
CREATE TYPE "StatutDemandeDocument" AS ENUM ('DEPOSEE', 'CONFORME', 'PAIEMENT_CONSTATE', 'DELIVREE', 'REJETEE');

-- CreateEnum
CREATE TYPE "ActionDemandeDocument" AS ENUM ('DEPOT', 'CONFORMITE', 'PAIEMENT', 'GENERATION', 'DELIVRANCE', 'REJET');

-- CreateEnum
CREATE TYPE "StatutDiplome" AS ENUM ('ELABORE', 'SIGNE_DEPARTEMENT', 'SIGNE_DIRECTION', 'DELIVRE', 'REJETE');

-- CreateEnum
CREATE TYPE "ActionDiplome" AS ENUM ('ELABORATION', 'SIGNATURE_DEPARTEMENT', 'SIGNATURE_DIRECTION', 'DELIVRANCE', 'REJET');

-- CreateTable
CREATE TABLE "DemandeDocument" (
    "id" TEXT NOT NULL,
    "etudiantId" TEXT NOT NULL,
    "type" "TypeDocumentOfficiel" NOT NULL,
    "anneeId" TEXT NOT NULL,
    "motifDemande" TEXT,
    "statut" "StatutDemandeDocument" NOT NULL DEFAULT 'DEPOSEE',
    "payante" BOOLEAN NOT NULL,
    "deposeParId" TEXT NOT NULL,
    "complement" TEXT,
    "conformeLe" TIMESTAMP(3),
    "paiementReference" TEXT,
    "paiementReferenceEnVigueur" TEXT,
    "paiementDate" DATE,
    "paiementMontant" INTEGER,
    "paiementConstateLe" TIMESTAMP(3),
    "documentId" TEXT,
    "genereLe" TIMESTAMP(3),
    "delivreLe" TIMESTAMP(3),
    "remisA" TEXT,
    "rejeteLe" TIMESTAMP(3),
    "motifRejet" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DemandeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalDemandeDocument" (
    "id" TEXT NOT NULL,
    "demandeId" TEXT NOT NULL,
    "action" "ActionDemandeDocument" NOT NULL,
    "statutAvant" "StatutDemandeDocument",
    "statutApres" "StatutDemandeDocument" NOT NULL,
    "motif" TEXT,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalDemandeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Diplome" (
    "id" TEXT NOT NULL,
    "etudiantId" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "departementId" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "mention" TEXT,
    "donnees" JSONB NOT NULL,
    "empreinte" TEXT NOT NULL,
    "statut" "StatutDiplome" NOT NULL DEFAULT 'ELABORE',
    "elaboreParId" TEXT NOT NULL,
    "signeDepartementLe" TIMESTAMP(3),
    "signeDepartementParId" TEXT,
    "signeDirectionLe" TIMESTAMP(3),
    "signeDirectionParId" TEXT,
    "documentId" TEXT,
    "delivreLe" TIMESTAMP(3),
    "remisA" TEXT,
    "rejeteLe" TIMESTAMP(3),
    "motifRejet" TEXT,
    "cleEnVigueur" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Diplome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalDiplome" (
    "id" TEXT NOT NULL,
    "diplomeId" TEXT NOT NULL,
    "action" "ActionDiplome" NOT NULL,
    "statutAvant" "StatutDiplome",
    "statutApres" "StatutDiplome" NOT NULL,
    "motif" TEXT,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalDiplome_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DemandeDocument_paiementReferenceEnVigueur_key" ON "DemandeDocument"("paiementReferenceEnVigueur");

-- CreateIndex
CREATE INDEX "DemandeDocument_etudiantId_createdAt_idx" ON "DemandeDocument"("etudiantId", "createdAt");

-- CreateIndex
CREATE INDEX "DemandeDocument_statut_type_createdAt_idx" ON "DemandeDocument"("statut", "type", "createdAt");

-- CreateIndex
CREATE INDEX "DemandeDocument_documentId_idx" ON "DemandeDocument"("documentId");

-- CreateIndex
CREATE INDEX "JournalDemandeDocument_demandeId_createdAt_idx" ON "JournalDemandeDocument"("demandeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Diplome_documentId_key" ON "Diplome"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "Diplome_cleEnVigueur_key" ON "Diplome"("cleEnVigueur");

-- CreateIndex
CREATE INDEX "Diplome_etudiantId_createdAt_idx" ON "Diplome"("etudiantId", "createdAt");

-- CreateIndex
CREATE INDEX "Diplome_statut_departementId_createdAt_idx" ON "Diplome"("statut", "departementId", "createdAt");

-- CreateIndex
CREATE INDEX "JournalDiplome_diplomeId_createdAt_idx" ON "JournalDiplome"("diplomeId", "createdAt");

-- AddForeignKey
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_etudiantId_fkey" FOREIGN KEY ("etudiantId") REFERENCES "Etudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeUniversitaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_deposeParId_fkey" FOREIGN KEY ("deposeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "DocumentGenere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalDemandeDocument" ADD CONSTRAINT "JournalDemandeDocument_demandeId_fkey" FOREIGN KEY ("demandeId") REFERENCES "DemandeDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalDemandeDocument" ADD CONSTRAINT "JournalDemandeDocument_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_etudiantId_fkey" FOREIGN KEY ("etudiantId") REFERENCES "Etudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeUniversitaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_departementId_fkey" FOREIGN KEY ("departementId") REFERENCES "Departement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_elaboreParId_fkey" FOREIGN KEY ("elaboreParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_signeDepartementParId_fkey" FOREIGN KEY ("signeDepartementParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_signeDirectionParId_fkey" FOREIGN KEY ("signeDirectionParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "DocumentGenere"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalDiplome" ADD CONSTRAINT "JournalDiplome_diplomeId_fkey" FOREIGN KEY ("diplomeId") REFERENCES "Diplome"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JournalDiplome" ADD CONSTRAINT "JournalDiplome_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;




-- Contraintes de cohérence (hors schéma Prisma). « IS NULL » et « IS NOT
-- NULL » explicites : un CHECK qui vaut NULL est accepté.

-- Conformité datée dès qu'une demande a passé le contrôle, jamais avant.
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_conformite_check" CHECK (
  ("statut" = 'DEPOSEE' AND "conformeLe" IS NULL AND "complement" IS NULL)
  OR ("statut" IN ('CONFORME', 'PAIEMENT_CONSTATE', 'DELIVREE') AND "conformeLe" IS NOT NULL)
  OR "statut" = 'REJETEE'
);

-- Paiement : référence, date et constat ensemble, sur une demande payante
-- seulement ; exigé pour PAIEMENT_CONSTATE et pour délivrer une demande
-- payante ; la copie « en vigueur » est la référence, effacée au rejet.
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_paiement_check" CHECK (
  ("paiementReference" IS NULL) = ("paiementDate" IS NULL)
  AND ("paiementReference" IS NULL) = ("paiementConstateLe" IS NULL)
  AND ("paiementReference" IS NULL OR "payante")
  AND ("paiementMontant" IS NULL OR ("paiementReference" IS NOT NULL AND "paiementMontant" > 0))
  AND ("statut" NOT IN ('PAIEMENT_CONSTATE', 'DELIVREE') OR NOT "payante" OR "paiementReference" IS NOT NULL)
  AND ("statut" <> 'PAIEMENT_CONSTATE' OR "payante")
  AND (
    ("statut" = 'REJETEE' AND "paiementReferenceEnVigueur" IS NULL)
    OR ("statut" <> 'REJETEE' AND "paiementReferenceEnVigueur" IS NOT DISTINCT FROM "paiementReference")
  )
);

-- Document généré : identifiant et date ensemble ; jamais sur une demande
-- rejetée (le rejet n'est possible qu'avant la génération).
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_generation_check" CHECK (
  ("documentId" IS NULL) = ("genereLe" IS NULL)
  AND ("statut" <> 'REJETEE' OR "documentId" IS NULL)
  AND ("statut" NOT IN ('DEPOSEE') OR "documentId" IS NULL)
);

-- Délivrance datée, adressée et documentée exactement pour une demande délivrée.
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_delivrance_check" CHECK (
  ("statut" = 'DELIVREE' AND "delivreLe" IS NOT NULL AND "remisA" IS NOT NULL AND "documentId" IS NOT NULL)
  OR ("statut" <> 'DELIVREE' AND "delivreLe" IS NULL AND "remisA" IS NULL)
);

-- Rejet daté et motivé exactement pour une demande rejetée.
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_rejet_check" CHECK (
  ("statut" = 'REJETEE' AND "rejeteLe" IS NOT NULL AND "motifRejet" IS NOT NULL)
  OR ("statut" <> 'REJETEE' AND "rejeteLe" IS NULL AND "motifRejet" IS NULL)
);

ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_version_check" CHECK ("version" >= 1);

-- Signatures ordonnées : celle du département (date et signataire ensemble)
-- dès SIGNE_DEPARTEMENT, celle de la direction exactement pour SIGNE_DIRECTION
-- et DELIVRE, et jamais sans celle du département.
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_signatures_check" CHECK (
  ("signeDepartementLe" IS NULL) = ("signeDepartementParId" IS NULL)
  AND ("signeDirectionLe" IS NULL) = ("signeDirectionParId" IS NULL)
  AND ("signeDirectionLe" IS NULL OR "signeDepartementLe" IS NOT NULL)
  AND ("statut" <> 'ELABORE' OR "signeDepartementLe" IS NULL)
  AND ("statut" NOT IN ('SIGNE_DEPARTEMENT', 'SIGNE_DIRECTION', 'DELIVRE') OR "signeDepartementLe" IS NOT NULL)
  AND (("statut" IN ('SIGNE_DIRECTION', 'DELIVRE')) = ("signeDirectionLe" IS NOT NULL))
  AND (("statut" IN ('SIGNE_DIRECTION', 'DELIVRE')) = ("documentId" IS NOT NULL))
);

-- Délivrance datée et adressée exactement pour un diplôme délivré.
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_delivrance_check" CHECK (
  ("statut" = 'DELIVRE' AND "delivreLe" IS NOT NULL AND "remisA" IS NOT NULL)
  OR ("statut" <> 'DELIVRE' AND "delivreLe" IS NULL AND "remisA" IS NULL)
);

-- Rejet daté et motivé exactement pour un diplôme rejeté, qui n'est plus en
-- vigueur (un autre diplôme peut alors être élaboré pour la même année).
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_rejet_check" CHECK (
  ("statut" = 'REJETE' AND "rejeteLe" IS NOT NULL AND "motifRejet" IS NOT NULL AND "cleEnVigueur" IS NULL)
  OR ("statut" <> 'REJETE' AND "rejeteLe" IS NULL AND "motifRejet" IS NULL AND "cleEnVigueur" IS NOT NULL)
);

ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_version_check" CHECK ("version" >= 1);
