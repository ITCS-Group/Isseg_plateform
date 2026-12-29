-- Fils de discussion de la messagerie interne. Migration additive : les
-- messages existants gardent deux colonnes nulles (aucun fil reconstitué).

-- AlterTable
ALTER TABLE "MessageInterne" ADD COLUMN     "filId" TEXT,
ADD COLUMN     "reponseAId" TEXT;

-- CreateIndex
CREATE INDEX "MessageInterne_filId_date_idx" ON "MessageInterne"("filId", "date");

-- AddForeignKey
ALTER TABLE "MessageInterne" ADD CONSTRAINT "MessageInterne_reponseAId_fkey" FOREIGN KEY ("reponseAId") REFERENCES "MessageInterne"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageInterne" ADD CONSTRAINT "MessageInterne_filId_fkey" FOREIGN KEY ("filId") REFERENCES "MessageInterne"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contrainte de cohérence (hors schéma Prisma) : une réponse a toujours un fil,
-- et un premier message n'en a jamais.
ALTER TABLE "MessageInterne" ADD CONSTRAINT "MessageInterne_fil_check" CHECK (("reponseAId" IS NULL) = ("filId" IS NULL));
