-- Accusés de lecture de la messagerie interne. Migration additive : les
-- messages déjà envoyés restent « non lus » jusqu'à leur prochaine ouverture.

-- CreateTable
CREATE TABLE "LectureMessage" (
    "messageId" TEXT NOT NULL,
    "utilisateurId" TEXT NOT NULL,
    "luLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LectureMessage_pkey" PRIMARY KEY ("messageId","utilisateurId")
);

-- CreateIndex
CREATE INDEX "LectureMessage_utilisateurId_idx" ON "LectureMessage"("utilisateurId");

-- AddForeignKey
ALTER TABLE "LectureMessage" ADD CONSTRAINT "LectureMessage_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "MessageInterne"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LectureMessage" ADD CONSTRAINT "LectureMessage_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
