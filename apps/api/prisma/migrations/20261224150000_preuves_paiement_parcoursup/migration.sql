-- Preuves de paiement Parcoursup (chantier S-01b).
-- CreateTable
CREATE TABLE "PreuvePaiementParcoursup" (
    "id" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "referenceRecu" TEXT NOT NULL,
    "datePaiement" DATE NOT NULL,
    "montant" INTEGER,
    "saisieParId" TEXT NOT NULL,
    "saisieLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "referenceEnVigueur" TEXT,
    "dossierEnVigueurId" TEXT,
    "annuleeLe" TIMESTAMP(3),
    "annuleeParId" TEXT,
    "motifAnnulation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PreuvePaiementParcoursup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PreuvePaiementParcoursup_referenceEnVigueur_key" ON "PreuvePaiementParcoursup"("referenceEnVigueur");

-- CreateIndex
CREATE UNIQUE INDEX "PreuvePaiementParcoursup_dossierEnVigueurId_key" ON "PreuvePaiementParcoursup"("dossierEnVigueurId");

-- CreateIndex
CREATE INDEX "PreuvePaiementParcoursup_dossierId_saisieLe_idx" ON "PreuvePaiementParcoursup"("dossierId", "saisieLe");

-- AddForeignKey
ALTER TABLE "PreuvePaiementParcoursup" ADD CONSTRAINT "PreuvePaiementParcoursup_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "DossierInscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreuvePaiementParcoursup" ADD CONSTRAINT "PreuvePaiementParcoursup_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreuvePaiementParcoursup" ADD CONSTRAINT "PreuvePaiementParcoursup_annuleeParId_fkey" FOREIGN KEY ("annuleeParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Cohérence de l'état « en vigueur » / « annulée » : les copies servant à
-- l'unicité n'existent que pour une preuve en vigueur, et une annulation est
-- toujours datée, attribuée et motivée.
ALTER TABLE "PreuvePaiementParcoursup" ADD CONSTRAINT "PreuvePaiementParcoursup_etat_check" CHECK (
  ("annuleeLe" IS NULL
    AND "referenceEnVigueur" = "referenceRecu"
    AND "dossierEnVigueurId" = "dossierId"
    AND "annuleeParId" IS NULL
    AND "motifAnnulation" IS NULL)
  OR
  ("annuleeLe" IS NOT NULL
    AND "referenceEnVigueur" IS NULL
    AND "dossierEnVigueurId" IS NULL
    AND "annuleeParId" IS NOT NULL
    AND "motifAnnulation" IS NOT NULL)
);

ALTER TABLE "PreuvePaiementParcoursup" ADD CONSTRAINT "PreuvePaiementParcoursup_montant_check" CHECK ("montant" IS NULL OR "montant" > 0);
