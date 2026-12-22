-- CreateEnum
CREATE TYPE "TypeLocal" AS ENUM ('SALLE_COURS', 'AMPHITHEATRE', 'LABORATOIRE', 'BUREAU', 'SALLE_INFORMATIQUE', 'BIBLIOTHEQUE', 'SANITAIRE', 'AUTRE');

-- CreateTable
CREATE TABLE "Local" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "batiment" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "type" "TypeLocal" NOT NULL,
    "capacite" INTEGER,
    "enChantier" BOOLEAN NOT NULL DEFAULT false,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Local_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Local_code_key" ON "Local"("code");

-- CreateIndex
CREATE INDEX "Local_batiment_idx" ON "Local"("batiment");

-- CreateIndex
CREATE INDEX "Local_type_idx" ON "Local"("type");

-- Capacité jamais négative (ajout manuel : Prisma ne génère pas les CHECK).
ALTER TABLE "Local" ADD CONSTRAINT "Local_capacite_positive_check" CHECK ("capacite" IS NULL OR "capacite" >= 0);
