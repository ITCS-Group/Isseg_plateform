-- Révocation d'un document généré (B-06c) : orthogonale au statut de
-- génération, définitive, datée, attribuée et motivée. Aucune ligne existante
-- n'est modifiée.

-- AlterTable
ALTER TABLE "DocumentGenere" ADD COLUMN     "motifRevocation" TEXT,
ADD COLUMN     "revoqueLe" TIMESTAMP(3),
ADD COLUMN     "revoqueParId" TEXT;

-- AddForeignKey
ALTER TABLE "DocumentGenere" ADD CONSTRAINT "DocumentGenere_revoqueParId_fkey" FOREIGN KEY ("revoqueParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contrainte CHECK ajoutée à la main (Prisma ne la modélise pas) : une
-- révocation porte toujours sa date, son auteur et un motif non vide.
ALTER TABLE "DocumentGenere" ADD CONSTRAINT "DocumentGenere_revocation_check" CHECK (
  ("revoqueLe" IS NULL AND "revoqueParId" IS NULL AND "motifRevocation" IS NULL)
  OR (
    "revoqueLe" IS NOT NULL AND "revoqueParId" IS NOT NULL
    AND "motifRevocation" IS NOT NULL AND btrim("motifRevocation") <> ''
  )
);
