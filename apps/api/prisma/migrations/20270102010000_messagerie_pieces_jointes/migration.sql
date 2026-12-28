-- Pièces jointes de la messagerie interne. Migration additive.

-- CreateTable
CREATE TABLE "PieceMessage" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "fichierId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PieceMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PieceMessage_fichierId_key" ON "PieceMessage"("fichierId");

-- CreateIndex
CREATE INDEX "PieceMessage_messageId_idx" ON "PieceMessage"("messageId");

-- AddForeignKey
ALTER TABLE "PieceMessage" ADD CONSTRAINT "PieceMessage_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MessageInterne"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceMessage" ADD CONSTRAINT "PieceMessage_fichierId_fkey" FOREIGN KEY ("fichierId") REFERENCES "FichierStocke"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
