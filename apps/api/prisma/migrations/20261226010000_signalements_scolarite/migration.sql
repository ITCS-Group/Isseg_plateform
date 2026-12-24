-- Signalements à la Scolarité : état civil et bourses (chantier S-09).
--
-- Signalement déposé par l'étudiant (pour lui-même) ou par la Scolarité,
-- instruit par la Scolarité : transmission tracée à un service extérieur à la
-- plateforme (service des examens pour l'état civil), puis clôture motivée.
-- Purement déclaratif : l'état civil de l'étudiant n'est jamais modifié,
-- aucune bourse n'est calculée ni payée. Création seulement : aucune table
-- existante n'est modifiée.

-- CreateEnum
CREATE TYPE "TypeSignalementScolarite" AS ENUM ('ETAT_CIVIL', 'BOURSE');

-- CreateEnum
CREATE TYPE "StatutSignalementScolarite" AS ENUM ('OUVERT', 'TRANSMIS', 'CLOS');

-- CreateTable
CREATE TABLE "SignalementScolarite" (
    "id" TEXT NOT NULL,
    "etudiantId" TEXT NOT NULL,
    "type" "TypeSignalementScolarite" NOT NULL,
    "champ" TEXT,
    "valeurConstatee" TEXT,
    "valeurAttendue" TEXT,
    "description" TEXT NOT NULL,
    "statut" "StatutSignalementScolarite" NOT NULL DEFAULT 'OUVERT',
    "signaleParId" TEXT NOT NULL,
    "transmisLe" TIMESTAMP(3),
    "transmisParId" TEXT,
    "transmisA" TEXT,
    "commentaireTransmission" TEXT,
    "closLe" TIMESTAMP(3),
    "closParId" TEXT,
    "motifCloture" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignalementScolarite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SignalementScolarite_etudiantId_createdAt_idx" ON "SignalementScolarite"("etudiantId", "createdAt");

-- CreateIndex
CREATE INDEX "SignalementScolarite_statut_type_createdAt_idx" ON "SignalementScolarite"("statut", "type", "createdAt");

-- AddForeignKey
ALTER TABLE "SignalementScolarite" ADD CONSTRAINT "SignalementScolarite_etudiantId_fkey" FOREIGN KEY ("etudiantId") REFERENCES "Etudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignalementScolarite" ADD CONSTRAINT "SignalementScolarite_signaleParId_fkey" FOREIGN KEY ("signaleParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignalementScolarite" ADD CONSTRAINT "SignalementScolarite_transmisParId_fkey" FOREIGN KEY ("transmisParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignalementScolarite" ADD CONSTRAINT "SignalementScolarite_closParId_fkey" FOREIGN KEY ("closParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- Contraintes de cohérence (hors schéma Prisma). « IS NULL » et « IS NOT
-- NULL » explicites : un CHECK qui vaut NULL est accepté.

-- État civil : champ et valeurs constatée et attendue renseignés. Bourse :
-- aucun des trois (signalement purement déclaratif).
ALTER TABLE "SignalementScolarite" ADD CONSTRAINT "SignalementScolarite_type_check" CHECK (
  ("type" = 'ETAT_CIVIL' AND "champ" IS NOT NULL AND "valeurConstatee" IS NOT NULL AND "valeurAttendue" IS NOT NULL)
  OR
  ("type" = 'BOURSE' AND "champ" IS NULL AND "valeurConstatee" IS NULL AND "valeurAttendue" IS NULL)
);

-- Transmission datée, attribuée et adressée exactement pour un signalement
-- transmis ; un signalement clos peut l'avoir été ou non ; un commentaire de
-- transmission n'existe qu'avec la transmission.
ALTER TABLE "SignalementScolarite" ADD CONSTRAINT "SignalementScolarite_transmission_check" CHECK (
  (
    ("statut" = 'OUVERT' AND "transmisLe" IS NULL AND "transmisParId" IS NULL AND "transmisA" IS NULL)
    OR
    ("statut" = 'TRANSMIS' AND "transmisLe" IS NOT NULL AND "transmisParId" IS NOT NULL AND "transmisA" IS NOT NULL)
    OR
    ("statut" = 'CLOS' AND ("transmisLe" IS NULL) = ("transmisParId" IS NULL)
      AND ("transmisLe" IS NULL) = ("transmisA" IS NULL))
  )
  AND ("transmisLe" IS NOT NULL OR "commentaireTransmission" IS NULL)
);

-- Clôture datée, attribuée et motivée exactement pour un signalement clos.
ALTER TABLE "SignalementScolarite" ADD CONSTRAINT "SignalementScolarite_cloture_check" CHECK (
  ("statut" = 'CLOS' AND "closLe" IS NOT NULL AND "closParId" IS NOT NULL AND "motifCloture" IS NOT NULL)
  OR
  ("statut" <> 'CLOS' AND "closLe" IS NULL AND "closParId" IS NULL AND "motifCloture" IS NULL)
);

ALTER TABLE "SignalementScolarite" ADD CONSTRAINT "SignalementScolarite_version_check" CHECK ("version" >= 1);
