-- CreateEnum
CREATE TYPE "EtapeCircuitNotes" AS ENUM ('SAISIE_ENSEIGNANT', 'SECTION', 'COMITE_PROGRAMME', 'CONSEIL_DEPARTEMENT', 'COMMISSION_PEDAGOGIQUE', 'GRAND_CONSEIL', 'PUBLIE');

-- CreateEnum
CREATE TYPE "DecisionCircuitNotes" AS ENUM ('APPROUVE', 'REJETE', 'RENVOYE');

-- CreateEnum
CREATE TYPE "SessionNotes" AS ENUM ('NORMALE', 'RATTRAPAGE');

-- CreateTable
CREATE TABLE "LotNotes" (
    "id" TEXT NOT NULL,
    "coursClasseId" TEXT NOT NULL,
    "anneeId" TEXT NOT NULL,
    "session" "SessionNotes" NOT NULL DEFAULT 'NORMALE',
    "etapeCourante" "EtapeCircuitNotes" NOT NULL DEFAULT 'SAISIE_ENSEIGNANT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LotNotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DecisionLotNotes" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "etape" "EtapeCircuitNotes" NOT NULL,
    "decision" "DecisionCircuitNotes" NOT NULL,
    "etapeResultante" "EtapeCircuitNotes" NOT NULL,
    "approbateurId" TEXT NOT NULL,
    "motif" TEXT,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DecisionLotNotes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LotNotes_etapeCourante_idx" ON "LotNotes"("etapeCourante");

-- CreateIndex
CREATE INDEX "LotNotes_anneeId_etapeCourante_idx" ON "LotNotes"("anneeId", "etapeCourante");

-- CreateIndex
CREATE UNIQUE INDEX "LotNotes_coursClasseId_anneeId_session_key" ON "LotNotes"("coursClasseId", "anneeId", "session");

-- CreateIndex
CREATE INDEX "DecisionLotNotes_lotId_decidedAt_idx" ON "DecisionLotNotes"("lotId", "decidedAt");

-- CreateIndex
CREATE INDEX "DecisionLotNotes_approbateurId_idx" ON "DecisionLotNotes"("approbateurId");

-- AddForeignKey
ALTER TABLE "LotNotes" ADD CONSTRAINT "LotNotes_coursClasseId_fkey" FOREIGN KEY ("coursClasseId") REFERENCES "CoursClasse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LotNotes" ADD CONSTRAINT "LotNotes_anneeId_fkey" FOREIGN KEY ("anneeId") REFERENCES "AnneeUniversitaire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionLotNotes" ADD CONSTRAINT "DecisionLotNotes_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "LotNotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DecisionLotNotes" ADD CONSTRAINT "DecisionLotNotes_approbateurId_fkey" FOREIGN KEY ("approbateurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- AddCheckConstraint (ajoutée à la main : Prisma ne sait pas exprimer une
-- contrainte CHECK dans le schéma, et ne la compare pas lors de `migrate dev`).
-- Un rejet ou un renvoi est toujours motivé (REGLES_IMPLEMENTATION § 2 règle 4) :
-- le motif est exigé et non vide pour toute décision autre que APPROUVE.
ALTER TABLE "DecisionLotNotes" ADD CONSTRAINT "DecisionLotNotes_motif_obligatoire_check" CHECK ("decision" = 'APPROUVE' OR ("motif" IS NOT NULL AND btrim("motif") <> ''));
