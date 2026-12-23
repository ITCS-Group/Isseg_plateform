-- Publication des notes (chantier N-04) : date de publication du lot et
-- preuve de communication des notes publiées à chaque étudiant
-- (REGLES_IMPLEMENTATION § 6.1). Ajouts seulement, aucune donnée modifiée.

-- AlterTable
ALTER TABLE "LotNotes" ADD COLUMN     "publieLe" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "CommunicationNotesEtudiant" (
    "id" TEXT NOT NULL,
    "lotId" TEXT NOT NULL,
    "etudiantId" TEXT NOT NULL,
    "misADispositionLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consulteLe" TIMESTAMP(3),

    CONSTRAINT "CommunicationNotesEtudiant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommunicationNotesEtudiant_etudiantId_misADispositionLe_idx" ON "CommunicationNotesEtudiant"("etudiantId", "misADispositionLe");

-- CreateIndex
CREATE UNIQUE INDEX "CommunicationNotesEtudiant_lotId_etudiantId_key" ON "CommunicationNotesEtudiant"("lotId", "etudiantId");

-- AddForeignKey
ALTER TABLE "CommunicationNotesEtudiant" ADD CONSTRAINT "CommunicationNotesEtudiant_lotId_fkey" FOREIGN KEY ("lotId") REFERENCES "LotNotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunicationNotesEtudiant" ADD CONSTRAINT "CommunicationNotesEtudiant_etudiantId_fkey" FOREIGN KEY ("etudiantId") REFERENCES "Etudiant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contrainte ajoutée à la main (Prisma ne décrit pas les contraintes CHECK
-- dans le schéma, et ne la compare pas lors de `migrate dev`).
-- Un lot porte une date de publication si et seulement s'il est publié.
ALTER TABLE "LotNotes" ADD CONSTRAINT "LotNotes_publieLe_coherent_check" CHECK (("etapeCourante" = 'PUBLIE') = ("publieLe" IS NOT NULL));
