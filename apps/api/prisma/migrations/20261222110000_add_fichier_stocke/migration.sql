-- CreateTable
CREATE TABLE "FichierStocke" (
    "id" TEXT NOT NULL,
    "cle" TEXT NOT NULL,
    "nomOriginal" TEXT NOT NULL,
    "typeMime" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "deposeParId" TEXT NOT NULL,
    "entity" TEXT,
    "entityId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FichierStocke_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FichierStocke_cle_key" ON "FichierStocke"("cle");

-- CreateIndex
CREATE INDEX "FichierStocke_deposeParId_createdAt_idx" ON "FichierStocke"("deposeParId", "createdAt");

-- CreateIndex
CREATE INDEX "FichierStocke_entity_entityId_idx" ON "FichierStocke"("entity", "entityId");

-- AddForeignKey
ALTER TABLE "FichierStocke" ADD CONSTRAINT "FichierStocke_deposeParId_fkey" FOREIGN KEY ("deposeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
