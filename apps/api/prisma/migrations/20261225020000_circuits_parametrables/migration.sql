-- Circuits paramétrables (chantier C-04) : moteur générique d'étapes ordonnées,
-- avec rôle responsable et délai par étape, décisions tracées, relances des
-- étapes en retard. Premier circuit : demande de reprise de cours (REPRISE_COURS),
-- branché sur le dossier d'abandon par le chantier S-07.

-- CreateEnum
CREATE TYPE "StatutInstanceCircuit" AS ENUM ('EN_COURS', 'TERMINE', 'ANNULE');

-- CreateEnum
CREATE TYPE "IssueCircuit" AS ENUM ('ACCORDE', 'REFUSE');

-- CreateEnum
CREATE TYPE "DecisionEtapeCircuit" AS ENUM ('FAVORABLE', 'DEFAVORABLE', 'ACCORDE', 'REFUSE', 'FAIT');

-- CreateTable
CREATE TABLE "InstanceCircuit" (
    "id" TEXT NOT NULL,
    "circuit" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "departementId" TEXT,
    "sectionId" TEXT,
    "initiateurId" TEXT NOT NULL,
    "etapes" JSONB NOT NULL,
    "etapeIndex" INTEGER NOT NULL DEFAULT 0,
    "rolesEtape" TEXT[],
    "etapeDebutLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "echeance" TIMESTAMP(3),
    "relances" INTEGER NOT NULL DEFAULT 0,
    "derniereRelanceLe" TIMESTAMP(3),
    "statut" "StatutInstanceCircuit" NOT NULL DEFAULT 'EN_COURS',
    "issue" "IssueCircuit",
    "motifAnnulation" TEXT,
    "closLe" TIMESTAMP(3),
    "objetEnCours" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstanceCircuit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DecisionCircuit" (
    "id" TEXT NOT NULL,
    "instanceId" TEXT NOT NULL,
    "etapeIndex" INTEGER NOT NULL,
    "etapeCode" TEXT NOT NULL,
    "decision" "DecisionEtapeCircuit" NOT NULL,
    "commentaire" TEXT,
    "auteurId" TEXT NOT NULL,
    "roleExerce" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DecisionCircuit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "InstanceCircuit_objetEnCours_key" ON "InstanceCircuit"("objetEnCours");

-- CreateIndex
CREATE INDEX "InstanceCircuit_statut_echeance_idx" ON "InstanceCircuit"("statut", "echeance");

-- CreateIndex
CREATE INDEX "InstanceCircuit_circuit_statut_createdAt_idx" ON "InstanceCircuit"("circuit", "statut", "createdAt");

-- CreateIndex
CREATE INDEX "InstanceCircuit_entity_entityId_idx" ON "InstanceCircuit"("entity", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "DecisionCircuit_instanceId_etapeIndex_key" ON "DecisionCircuit"("instanceId", "etapeIndex");

-- AddForeignKey
ALTER TABLE "InstanceCircuit" ADD CONSTRAINT "InstanceCircuit_initiateurId_fkey" FOREIGN KEY ("initiateurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionCircuit" ADD CONSTRAINT "DecisionCircuit_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "InstanceCircuit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionCircuit" ADD CONSTRAINT "DecisionCircuit_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contraintes de cohérence (écrites à la main) : une instance en cours porte sa
-- clé d'unicité et n'est pas close ; une instance close n'en porte plus ; seule
-- une annulation porte un motif.
ALTER TABLE "InstanceCircuit" ADD CONSTRAINT "InstanceCircuit_version_check" CHECK ("version" >= 1);
ALTER TABLE "InstanceCircuit" ADD CONSTRAINT "InstanceCircuit_etapeIndex_check" CHECK ("etapeIndex" >= 0);
ALTER TABLE "InstanceCircuit" ADD CONSTRAINT "InstanceCircuit_relances_check" CHECK ("relances" >= 0);
ALTER TABLE "InstanceCircuit" ADD CONSTRAINT "InstanceCircuit_en_cours_check"
  CHECK (("statut" = 'EN_COURS') = ("objetEnCours" IS NOT NULL));
ALTER TABLE "InstanceCircuit" ADD CONSTRAINT "InstanceCircuit_cloture_check"
  CHECK (("statut" = 'EN_COURS') = ("closLe" IS NULL));
ALTER TABLE "InstanceCircuit" ADD CONSTRAINT "InstanceCircuit_annulation_check"
  CHECK (("statut" = 'ANNULE') = ("motifAnnulation" IS NOT NULL));
ALTER TABLE "DecisionCircuit" ADD CONSTRAINT "DecisionCircuit_etapeIndex_check" CHECK ("etapeIndex" >= 0);
