-- Projets d'actes du Secrétariat central (chantier C-03).
--
-- Le service rédige des projets d'actes à partir de modèles ; chaque
-- modification crée une révision complète, conservée avec son empreinte
-- SHA-256 ; l'autorité signe la révision soumise ou renvoie le projet avec un
-- motif. Le numéro de l'acte n'existe qu'après la signature : elle enregistre
-- l'acte au registre des actes (Courrier, registre ACTE) et le projet garde ce
-- lien (« courrierId »). Uniquement des créations : aucune table existante
-- n'est modifiée.

-- CreateEnum
CREATE TYPE "StatutProjetActe" AS ENUM ('BROUILLON', 'SOUMIS', 'RENVOYE', 'SIGNE', 'ABANDONNE');

-- CreateEnum
CREATE TYPE "ActionProjetActe" AS ENUM ('CREATION', 'REVISION', 'SOUMISSION', 'RENVOI', 'SIGNATURE', 'ABANDON');

-- CreateTable
CREATE TABLE "ModeleActe" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "rubrique" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "corps" TEXT NOT NULL,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "creeParId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModeleActe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjetActe" (
    "id" TEXT NOT NULL,
    "rubrique" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "statut" "StatutProjetActe" NOT NULL DEFAULT 'BROUILLON',
    "modeleId" TEXT,
    "redacteurId" TEXT NOT NULL,
    "revisionCourante" INTEGER NOT NULL DEFAULT 1,
    "soumisLe" TIMESTAMP(3),
    "motifRenvoi" TEXT,
    "signeParId" TEXT,
    "signeLe" TIMESTAMP(3),
    "revisionSigneeId" TEXT,
    "empreinteSignee" TEXT,
    "courrierId" TEXT,
    "abandonneLe" TIMESTAMP(3),
    "abandonneParId" TEXT,
    "motifAbandon" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjetActe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevisionProjetActe" (
    "id" TEXT NOT NULL,
    "projetId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "rubrique" TEXT NOT NULL,
    "objet" TEXT NOT NULL,
    "corps" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "auteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RevisionProjetActe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HistoriqueProjetActe" (
    "id" TEXT NOT NULL,
    "projetId" TEXT NOT NULL,
    "action" "ActionProjetActe" NOT NULL,
    "statutAvant" "StatutProjetActe",
    "statutApres" "StatutProjetActe" NOT NULL,
    "revision" INTEGER NOT NULL,
    "motif" TEXT,
    "acteurId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HistoriqueProjetActe_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ModeleActe_code_key" ON "ModeleActe"("code");

-- CreateIndex
CREATE INDEX "ModeleActe_rubrique_actif_idx" ON "ModeleActe"("rubrique", "actif");

-- CreateIndex
CREATE UNIQUE INDEX "ProjetActe_revisionSigneeId_key" ON "ProjetActe"("revisionSigneeId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjetActe_courrierId_key" ON "ProjetActe"("courrierId");

-- CreateIndex
CREATE INDEX "ProjetActe_statut_updatedAt_idx" ON "ProjetActe"("statut", "updatedAt");

-- CreateIndex
CREATE INDEX "ProjetActe_redacteurId_createdAt_idx" ON "ProjetActe"("redacteurId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RevisionProjetActe_projetId_numero_key" ON "RevisionProjetActe"("projetId", "numero");

-- CreateIndex
CREATE INDEX "HistoriqueProjetActe_projetId_createdAt_idx" ON "HistoriqueProjetActe"("projetId", "createdAt");

-- AddForeignKey
ALTER TABLE "ModeleActe" ADD CONSTRAINT "ModeleActe_creeParId_fkey" FOREIGN KEY ("creeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_modeleId_fkey" FOREIGN KEY ("modeleId") REFERENCES "ModeleActe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_redacteurId_fkey" FOREIGN KEY ("redacteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_signeParId_fkey" FOREIGN KEY ("signeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_abandonneParId_fkey" FOREIGN KEY ("abandonneParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_revisionSigneeId_fkey" FOREIGN KEY ("revisionSigneeId") REFERENCES "RevisionProjetActe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_courrierId_fkey" FOREIGN KEY ("courrierId") REFERENCES "Courrier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionProjetActe" ADD CONSTRAINT "RevisionProjetActe_projetId_fkey" FOREIGN KEY ("projetId") REFERENCES "ProjetActe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionProjetActe" ADD CONSTRAINT "RevisionProjetActe_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueProjetActe" ADD CONSTRAINT "HistoriqueProjetActe_projetId_fkey" FOREIGN KEY ("projetId") REFERENCES "ProjetActe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HistoriqueProjetActe" ADD CONSTRAINT "HistoriqueProjetActe_acteurId_fkey" FOREIGN KEY ("acteurId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─── Contraintes de cohérence (hors schéma Prisma) ──────────────────────────

-- Signature : un projet signé porte son signataire, sa date, la révision
-- signée, son empreinte et l'acte numéroté ; un projet non signé n'en porte
-- aucun.
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_signature_check" CHECK (
  ("statut" = 'SIGNE'
    AND "signeParId" IS NOT NULL
    AND "signeLe" IS NOT NULL
    AND "revisionSigneeId" IS NOT NULL
    AND "empreinteSignee" IS NOT NULL
    AND "courrierId" IS NOT NULL)
  OR
  ("statut" <> 'SIGNE'
    AND "signeParId" IS NULL
    AND "signeLe" IS NULL
    AND "revisionSigneeId" IS NULL
    AND "empreinteSignee" IS NULL
    AND "courrierId" IS NULL)
);

-- Abandon : daté, attribué et motivé, et seulement pour un projet abandonné.
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_abandon_check" CHECK (
  ("statut" = 'ABANDONNE'
    AND "abandonneLe" IS NOT NULL
    AND "abandonneParId" IS NOT NULL
    AND "motifAbandon" IS NOT NULL)
  OR
  ("statut" <> 'ABANDONNE'
    AND "abandonneLe" IS NULL
    AND "abandonneParId" IS NULL
    AND "motifAbandon" IS NULL)
);

-- Un projet renvoyé porte le motif du renvoi.
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_renvoi_check" CHECK (
  "statut" <> 'RENVOYE' OR "motifRenvoi" IS NOT NULL
);

-- Un projet soumis, renvoyé ou signé a été soumis au moins une fois.
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_soumission_check" CHECK (
  "statut" NOT IN ('SOUMIS', 'RENVOYE', 'SIGNE') OR "soumisLe" IS NOT NULL
);

ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_revisionCourante_check" CHECK ("revisionCourante" >= 1);

-- Empreinte SHA-256 en hexadécimal minuscule ; révisions numérotées à partir de 1.
ALTER TABLE "ProjetActe" ADD CONSTRAINT "ProjetActe_empreinte_check" CHECK (
  "empreinteSignee" IS NULL OR "empreinteSignee" ~ '^[0-9a-f]{64}$'
);
ALTER TABLE "RevisionProjetActe" ADD CONSTRAINT "RevisionProjetActe_sha256_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "RevisionProjetActe" ADD CONSTRAINT "RevisionProjetActe_numero_check" CHECK ("numero" >= 1);
ALTER TABLE "HistoriqueProjetActe" ADD CONSTRAINT "HistoriqueProjetActe_revision_check" CHECK ("revision" >= 1);

-- Un renvoi ou un abandon est toujours motivé.
ALTER TABLE "HistoriqueProjetActe" ADD CONSTRAINT "HistoriqueProjetActe_motif_check" CHECK (
  "action" NOT IN ('RENVOI', 'ABANDON') OR "motif" IS NOT NULL
);

-- Un acte enregistré au registre ne provient que d'un seul projet (index
-- unique « ProjetActe_courrierId_key » ci-dessus) ; un modèle ne se supprime
-- pas tant qu'un projet y renvoie (clé étrangère RESTRICT).
