-- Annulation des documents officiels et des diplômes déjà numérotés (S-05c) :
-- date et motif, et contraintes de cohérence étendues au statut annulé.
-- Aucune ligne existante n'est modifiée ; les contraintes remplacées restent
-- vraies pour toutes les lignes existantes.

-- AlterTable
ALTER TABLE "DemandeDocument" ADD COLUMN     "annuleeLe" TIMESTAMP(3),
ADD COLUMN     "motifAnnulation" TEXT;

-- AlterTable
ALTER TABLE "Diplome" ADD COLUMN     "annuleLe" TIMESTAMP(3),
ADD COLUMN     "motifAnnulation" TEXT;

-- Contraintes de cohérence (hors schéma Prisma) ───────────────────────────

-- Une demande annulée avait passé le contrôle de conformité.
ALTER TABLE "DemandeDocument" DROP CONSTRAINT "DemandeDocument_conformite_check";
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_conformite_check" CHECK (
  ("statut" = 'DEPOSEE' AND "conformeLe" IS NULL AND "complement" IS NULL)
  OR ("statut" IN ('CONFORME', 'PAIEMENT_CONSTATE', 'DELIVREE', 'ANNULEE') AND "conformeLe" IS NOT NULL)
  OR "statut" = 'REJETEE'
);

-- L'annulation, comme le rejet, libère le reçu (copie « en vigueur » effacée).
ALTER TABLE "DemandeDocument" DROP CONSTRAINT "DemandeDocument_paiement_check";
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_paiement_check" CHECK (
  ("paiementReference" IS NULL) = ("paiementDate" IS NULL)
  AND ("paiementReference" IS NULL) = ("paiementConstateLe" IS NULL)
  AND ("paiementReference" IS NULL OR "payante")
  AND ("paiementMontant" IS NULL OR ("paiementReference" IS NOT NULL AND "paiementMontant" > 0))
  AND ("statut" NOT IN ('PAIEMENT_CONSTATE', 'DELIVREE', 'ANNULEE') OR NOT "payante" OR "paiementReference" IS NOT NULL)
  AND ("statut" <> 'PAIEMENT_CONSTATE' OR "payante")
  AND (
    ("statut" IN ('REJETEE', 'ANNULEE') AND "paiementReferenceEnVigueur" IS NULL)
    OR (
      "statut" NOT IN ('REJETEE', 'ANNULEE')
      AND "paiementReferenceEnVigueur" IS NOT DISTINCT FROM "paiementReference"
    )
  )
);

-- L'annulation porte sur un document numéroté ; avant, c'est un rejet.
ALTER TABLE "DemandeDocument" DROP CONSTRAINT "DemandeDocument_generation_check";
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_generation_check" CHECK (
  ("documentId" IS NULL) = ("genereLe" IS NULL)
  AND ("statut" <> 'REJETEE' OR "documentId" IS NULL)
  AND ("statut" <> 'DEPOSEE' OR "documentId" IS NULL)
  AND ("statut" <> 'ANNULEE' OR "documentId" IS NOT NULL)
);

-- Une demande annulée garde la trace de sa délivrance, si elle a eu lieu.
ALTER TABLE "DemandeDocument" DROP CONSTRAINT "DemandeDocument_delivrance_check";
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_delivrance_check" CHECK (
  ("statut" = 'DELIVREE' AND "delivreLe" IS NOT NULL AND "remisA" IS NOT NULL AND "documentId" IS NOT NULL)
  OR ("statut" = 'ANNULEE' AND ("delivreLe" IS NULL) = ("remisA" IS NULL))
  OR ("statut" NOT IN ('DELIVREE', 'ANNULEE') AND "delivreLe" IS NULL AND "remisA" IS NULL)
);

-- Annulation datée et motivée exactement pour une demande annulée.
ALTER TABLE "DemandeDocument" ADD CONSTRAINT "DemandeDocument_annulation_check" CHECK (
  ("statut" = 'ANNULEE' AND "annuleeLe" IS NOT NULL AND "motifAnnulation" IS NOT NULL)
  OR ("statut" <> 'ANNULEE' AND "annuleeLe" IS NULL AND "motifAnnulation" IS NULL)
);

-- Un diplôme annulé garde ses deux signatures et son document.
ALTER TABLE "Diplome" DROP CONSTRAINT "Diplome_signatures_check";
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_signatures_check" CHECK (
  ("signeDepartementLe" IS NULL) = ("signeDepartementParId" IS NULL)
  AND ("signeDirectionLe" IS NULL) = ("signeDirectionParId" IS NULL)
  AND ("signeDirectionLe" IS NULL OR "signeDepartementLe" IS NOT NULL)
  AND ("statut" <> 'ELABORE' OR "signeDepartementLe" IS NULL)
  AND (
    "statut" NOT IN ('SIGNE_DEPARTEMENT', 'SIGNE_DIRECTION', 'DELIVRE', 'ANNULE')
    OR "signeDepartementLe" IS NOT NULL
  )
  AND (("statut" IN ('SIGNE_DIRECTION', 'DELIVRE', 'ANNULE')) = ("signeDirectionLe" IS NOT NULL))
  AND (("statut" IN ('SIGNE_DIRECTION', 'DELIVRE', 'ANNULE')) = ("documentId" IS NOT NULL))
);

ALTER TABLE "Diplome" DROP CONSTRAINT "Diplome_delivrance_check";
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_delivrance_check" CHECK (
  ("statut" = 'DELIVRE' AND "delivreLe" IS NOT NULL AND "remisA" IS NOT NULL)
  OR ("statut" = 'ANNULE' AND ("delivreLe" IS NULL) = ("remisA" IS NULL))
  OR ("statut" NOT IN ('DELIVRE', 'ANNULE') AND "delivreLe" IS NULL AND "remisA" IS NULL)
);

-- Rejet et annulation datés et motivés, chacun pour son statut ; un diplôme
-- rejeté ou annulé n'est plus en vigueur (un autre peut être élaboré).
ALTER TABLE "Diplome" DROP CONSTRAINT "Diplome_rejet_check";
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_rejet_check" CHECK (
  ("statut" = 'REJETE' AND "rejeteLe" IS NOT NULL AND "motifRejet" IS NOT NULL)
  OR ("statut" <> 'REJETE' AND "rejeteLe" IS NULL AND "motifRejet" IS NULL)
);
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_annulation_check" CHECK (
  ("statut" = 'ANNULE' AND "annuleLe" IS NOT NULL AND "motifAnnulation" IS NOT NULL)
  OR ("statut" <> 'ANNULE' AND "annuleLe" IS NULL AND "motifAnnulation" IS NULL)
);
ALTER TABLE "Diplome" ADD CONSTRAINT "Diplome_en_vigueur_check" CHECK (
  ("statut" IN ('REJETE', 'ANNULE')) = ("cleEnVigueur" IS NULL)
);
