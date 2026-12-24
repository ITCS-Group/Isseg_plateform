-- Diffusions ciblées (chantier B-07).
-- CreateEnum
CREATE TYPE "TypeCibleDiffusion" AS ENUM ('ROLE', 'DEPARTEMENT', 'SECTION');

-- CreateEnum
CREATE TYPE "PublicDiffusion" AS ENUM ('PERSONNEL', 'ETUDIANTS', 'TOUS');

-- AlterEnum
ALTER TYPE "CategorieNotification" ADD VALUE 'ANNONCE';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "diffusionId" TEXT;

-- CreateTable
CREATE TABLE "Diffusion" (
    "id" TEXT NOT NULL,
    "emetteurId" TEXT NOT NULL,
    "categorie" "CategorieNotification" NOT NULL,
    "titre" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "lien" TEXT,
    "entity" TEXT,
    "entityId" TEXT,
    "requiertAccuse" BOOLEAN NOT NULL,
    "typeCible" "TypeCibleDiffusion" NOT NULL,
    "cibleRef" TEXT NOT NULL,
    "cibleLibelle" TEXT NOT NULL,
    "publicCible" "PublicDiffusion",
    "nombreDestinataires" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Diffusion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Diffusion_emetteurId_createdAt_idx" ON "Diffusion"("emetteurId", "createdAt");

-- CreateIndex
CREATE INDEX "Diffusion_createdAt_idx" ON "Diffusion"("createdAt");

-- CreateIndex
CREATE INDEX "Notification_diffusionId_accuseLe_idx" ON "Notification"("diffusionId", "accuseLe");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_diffusionId_fkey" FOREIGN KEY ("diffusionId") REFERENCES "Diffusion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Diffusion" ADD CONSTRAINT "Diffusion_emetteurId_fkey" FOREIGN KEY ("emetteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Une diffusion compte au moins un destinataire.
ALTER TABLE "Diffusion" ADD CONSTRAINT "Diffusion_nombreDestinataires_check" CHECK ("nombreDestinataires" > 0);

-- Un public n'existe que pour un département ou une section.
ALTER TABLE "Diffusion" ADD CONSTRAINT "Diffusion_publicCible_check" CHECK (
  ("typeCible" = 'ROLE' AND "publicCible" IS NULL)
  OR ("typeCible" <> 'ROLE' AND "publicCible" IS NOT NULL)
);
