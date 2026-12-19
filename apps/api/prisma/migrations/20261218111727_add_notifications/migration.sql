-- CreateEnum
CREATE TYPE "CategorieNotification" AS ENUM ('VALIDATION_NOTES', 'INSCRIPTION', 'FINANCE', 'COURRIER', 'SUPPORT_IT', 'SYSTEME');

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "destinataireId" TEXT NOT NULL,
    "categorie" "CategorieNotification" NOT NULL,
    "titre" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "lien" TEXT,
    "entity" TEXT,
    "entityId" TEXT,
    "requiertAccuse" BOOLEAN NOT NULL DEFAULT false,
    "lueLe" TIMESTAMP(3),
    "accuseLe" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notification_destinataireId_lueLe_createdAt_idx" ON "Notification"("destinataireId", "lueLe", "createdAt");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_destinataireId_fkey" FOREIGN KEY ("destinataireId") REFERENCES "Utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;
