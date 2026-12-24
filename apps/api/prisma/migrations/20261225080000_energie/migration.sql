-- Énergie : groupes électrogènes, relevés de carburant et coupures de courant
-- (chantier MB-02, entretien Groupe 6 : suivi du carburant du groupe
-- électrogène et des coupures).
--
-- Créations seulement : aucune table existante n'est modifiée (relations
-- inverses de Utilisateur et de Local côté Prisma, sans colonne). Volumes en
-- litres (hypothèse de première version). Les contraintes CHECK écrites à la
-- main en fin de fichier tiennent la cohérence en second rideau du service.

-- CreateEnum
CREATE TYPE "TypeReleveCarburant" AS ENUM ('NIVEAU', 'APPROVISIONNEMENT');

-- CreateTable
CREATE TABLE "GroupeElectrogene" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "localId" TEXT,
    "capaciteLitres" DECIMAL(10,2) NOT NULL,
    "seuilAlerteLitres" DECIMAL(10,2),
    "alerteActive" BOOLEAN NOT NULL DEFAULT false,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GroupeElectrogene_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReleveCarburant" (
    "id" TEXT NOT NULL,
    "groupeId" TEXT NOT NULL,
    "type" "TypeReleveCarburant" NOT NULL,
    "releveLe" TIMESTAMP(3) NOT NULL,
    "niveauLitres" DECIMAL(10,2) NOT NULL,
    "quantiteLitres" DECIMAL(10,2),
    "montant" DECIMAL(15,2),
    "fournisseur" TEXT,
    "observations" TEXT,
    "saisiParId" TEXT NOT NULL,
    "annuleLe" TIMESTAMP(3),
    "annuleParId" TEXT,
    "motifAnnulation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReleveCarburant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoupureCourant" (
    "id" TEXT NOT NULL,
    "debut" TIMESTAMP(3) NOT NULL,
    "fin" TIMESTAMP(3),
    "groupeId" TEXT,
    "groupeDemarre" BOOLEAN NOT NULL DEFAULT false,
    "observations" TEXT,
    "saisieParId" TEXT NOT NULL,
    "annuleeLe" TIMESTAMP(3),
    "annuleeParId" TEXT,
    "motifAnnulation" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoupureCourant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GroupeElectrogene_code_key" ON "GroupeElectrogene"("code");

-- CreateIndex
CREATE INDEX "GroupeElectrogene_localId_idx" ON "GroupeElectrogene"("localId");

-- CreateIndex
CREATE INDEX "ReleveCarburant_groupeId_releveLe_idx" ON "ReleveCarburant"("groupeId", "releveLe");

-- CreateIndex
CREATE INDEX "CoupureCourant_debut_idx" ON "CoupureCourant"("debut");

-- CreateIndex
CREATE INDEX "CoupureCourant_groupeId_debut_idx" ON "CoupureCourant"("groupeId", "debut");

-- AddForeignKey
ALTER TABLE "GroupeElectrogene" ADD CONSTRAINT "GroupeElectrogene_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReleveCarburant" ADD CONSTRAINT "ReleveCarburant_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "GroupeElectrogene"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReleveCarburant" ADD CONSTRAINT "ReleveCarburant_saisiParId_fkey" FOREIGN KEY ("saisiParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReleveCarburant" ADD CONSTRAINT "ReleveCarburant_annuleParId_fkey" FOREIGN KEY ("annuleParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoupureCourant" ADD CONSTRAINT "CoupureCourant_groupeId_fkey" FOREIGN KEY ("groupeId") REFERENCES "GroupeElectrogene"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoupureCourant" ADD CONSTRAINT "CoupureCourant_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoupureCourant" ADD CONSTRAINT "CoupureCourant_annuleeParId_fkey" FOREIGN KEY ("annuleeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes de cohérence (hors schéma Prisma).

-- Groupe : capacité positive, seuil propre positif et inférieur à la capacité.
ALTER TABLE "GroupeElectrogene" ADD CONSTRAINT "GroupeElectrogene_volumes_check" CHECK (
  "capaciteLitres" > 0
  AND ("seuilAlerteLitres" IS NULL OR ("seuilAlerteLitres" > 0 AND "seuilAlerteLitres" < "capaciteLitres"))
);

-- Relevé : niveau jamais négatif ; un relevé de niveau ne porte ni quantité,
-- ni montant, ni fournisseur ; une livraison porte une quantité positive et
-- le niveau constaté après le plein n'est pas inférieur à cette quantité.
ALTER TABLE "ReleveCarburant" ADD CONSTRAINT "ReleveCarburant_type_check" CHECK (
  "niveauLitres" >= 0
  AND ("montant" IS NULL OR "montant" >= 0)
  AND (
    ("type" = 'NIVEAU'
      AND "quantiteLitres" IS NULL
      AND "montant" IS NULL
      AND "fournisseur" IS NULL)
    OR
    ("type" = 'APPROVISIONNEMENT'
      AND "quantiteLitres" IS NOT NULL
      AND "quantiteLitres" > 0
      AND "niveauLitres" >= "quantiteLitres")
  )
);

-- Annulation d'un relevé : datée, attribuée et motivée, ou absente.
ALTER TABLE "ReleveCarburant" ADD CONSTRAINT "ReleveCarburant_annulation_check" CHECK (
  ("annuleLe" IS NULL AND "annuleParId" IS NULL AND "motifAnnulation" IS NULL)
  OR ("annuleLe" IS NOT NULL AND "annuleParId" IS NOT NULL AND "motifAnnulation" IS NOT NULL)
);

-- Coupure : fin après le début ; un groupe démarré est toujours indiqué.
ALTER TABLE "CoupureCourant" ADD CONSTRAINT "CoupureCourant_coherence_check" CHECK (
  ("fin" IS NULL OR "fin" > "debut")
  AND (NOT "groupeDemarre" OR "groupeId" IS NOT NULL)
);

-- Annulation d'une coupure : datée, attribuée et motivée, ou absente.
ALTER TABLE "CoupureCourant" ADD CONSTRAINT "CoupureCourant_annulation_check" CHECK (
  ("annuleeLe" IS NULL AND "annuleeParId" IS NULL AND "motifAnnulation" IS NULL)
  OR ("annuleeLe" IS NOT NULL AND "annuleeParId" IS NOT NULL AND "motifAnnulation" IS NOT NULL)
);
