-- CreateEnum
CREATE TYPE "TypeMouvementConsommable" AS ENUM ('ENTREE', 'SORTIE');

-- CreateTable
CREATE TABLE "Laboratoire" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "localId" TEXT,
    "responsableId" TEXT,
    "actif" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Laboratoire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EquipementLaboratoire" (
    "id" TEXT NOT NULL,
    "laboratoireId" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "quantite" INTEGER NOT NULL,
    "enPanne" INTEGER NOT NULL DEFAULT 0,
    "observations" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EquipementLaboratoire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConsommableLaboratoire" (
    "id" TEXT NOT NULL,
    "laboratoireId" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "unite" TEXT NOT NULL,
    "seuilAlerte" DECIMAL(12,3),
    "stock" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConsommableLaboratoire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MouvementConsommable" (
    "id" TEXT NOT NULL,
    "consommableId" TEXT NOT NULL,
    "type" "TypeMouvementConsommable" NOT NULL,
    "date" DATE NOT NULL,
    "quantite" DECIMAL(12,3) NOT NULL,
    "motif" TEXT,
    "seanceId" TEXT,
    "saisiParId" TEXT NOT NULL,
    "annuleLe" TIMESTAMP(3),
    "annuleParId" TEXT,
    "motifAnnulation" TEXT,
    "cleIdempotence" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MouvementConsommable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeanceTp" (
    "id" TEXT NOT NULL,
    "laboratoireId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "debut" INTEGER NOT NULL,
    "fin" INTEGER NOT NULL,
    "intitule" TEXT NOT NULL,
    "classeId" TEXT,
    "effectif" INTEGER NOT NULL,
    "observations" TEXT,
    "saisieParId" TEXT NOT NULL,
    "annuleeLe" TIMESTAMP(3),
    "annuleeParId" TEXT,
    "motifAnnulation" TEXT,
    "cleIdempotence" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeanceTp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Laboratoire_code_key" ON "Laboratoire"("code");

-- CreateIndex
CREATE INDEX "Laboratoire_responsableId_idx" ON "Laboratoire"("responsableId");

-- CreateIndex
CREATE INDEX "Laboratoire_localId_idx" ON "Laboratoire"("localId");

-- CreateIndex
CREATE UNIQUE INDEX "EquipementLaboratoire_laboratoireId_designation_key" ON "EquipementLaboratoire"("laboratoireId", "designation");

-- CreateIndex
CREATE UNIQUE INDEX "ConsommableLaboratoire_laboratoireId_designation_key" ON "ConsommableLaboratoire"("laboratoireId", "designation");

-- CreateIndex
CREATE UNIQUE INDEX "MouvementConsommable_cleIdempotence_key" ON "MouvementConsommable"("cleIdempotence");

-- CreateIndex
CREATE INDEX "MouvementConsommable_consommableId_date_idx" ON "MouvementConsommable"("consommableId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "MouvementConsommable_seanceId_consommableId_key" ON "MouvementConsommable"("seanceId", "consommableId");

-- CreateIndex
CREATE UNIQUE INDEX "SeanceTp_cleIdempotence_key" ON "SeanceTp"("cleIdempotence");

-- CreateIndex
CREATE INDEX "SeanceTp_laboratoireId_date_idx" ON "SeanceTp"("laboratoireId", "date");

-- CreateIndex
CREATE INDEX "SeanceTp_classeId_idx" ON "SeanceTp"("classeId");

-- AddForeignKey
ALTER TABLE "Laboratoire" ADD CONSTRAINT "Laboratoire_localId_fkey" FOREIGN KEY ("localId") REFERENCES "Local"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Laboratoire" ADD CONSTRAINT "Laboratoire_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipementLaboratoire" ADD CONSTRAINT "EquipementLaboratoire_laboratoireId_fkey" FOREIGN KEY ("laboratoireId") REFERENCES "Laboratoire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConsommableLaboratoire" ADD CONSTRAINT "ConsommableLaboratoire_laboratoireId_fkey" FOREIGN KEY ("laboratoireId") REFERENCES "Laboratoire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MouvementConsommable" ADD CONSTRAINT "MouvementConsommable_consommableId_fkey" FOREIGN KEY ("consommableId") REFERENCES "ConsommableLaboratoire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MouvementConsommable" ADD CONSTRAINT "MouvementConsommable_seanceId_fkey" FOREIGN KEY ("seanceId") REFERENCES "SeanceTp"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MouvementConsommable" ADD CONSTRAINT "MouvementConsommable_saisiParId_fkey" FOREIGN KEY ("saisiParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MouvementConsommable" ADD CONSTRAINT "MouvementConsommable_annuleParId_fkey" FOREIGN KEY ("annuleParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeanceTp" ADD CONSTRAINT "SeanceTp_laboratoireId_fkey" FOREIGN KEY ("laboratoireId") REFERENCES "Laboratoire"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeanceTp" ADD CONSTRAINT "SeanceTp_classeId_fkey" FOREIGN KEY ("classeId") REFERENCES "Classe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeanceTp" ADD CONSTRAINT "SeanceTp_saisieParId_fkey" FOREIGN KEY ("saisieParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeanceTp" ADD CONSTRAINT "SeanceTp_annuleeParId_fkey" FOREIGN KEY ("annuleeParId") REFERENCES "Utilisateur"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contrôles que Prisma ne sait pas décrire
ALTER TABLE "EquipementLaboratoire"
  ADD CONSTRAINT "EquipementLaboratoire_quantites_check" CHECK ("enPanne" >= 0 AND "enPanne" <= "quantite");

ALTER TABLE "ConsommableLaboratoire"
  ADD CONSTRAINT "ConsommableLaboratoire_stock_check" CHECK ("stock" >= 0),
  ADD CONSTRAINT "ConsommableLaboratoire_seuil_check" CHECK ("seuilAlerte" > 0);

-- Une sortie se justifie par sa séance ou par un motif ; une entrée n'a pas de séance.
ALTER TABLE "MouvementConsommable"
  ADD CONSTRAINT "MouvementConsommable_quantite_check" CHECK ("quantite" > 0),
  ADD CONSTRAINT "MouvementConsommable_origine_check" CHECK (
    ("type" = 'ENTREE' AND "seanceId" IS NULL)
    OR ("type" = 'SORTIE' AND ("seanceId" IS NOT NULL OR "motif" IS NOT NULL))
  ),
  ADD CONSTRAINT "MouvementConsommable_annulation_check" CHECK (
    ("annuleLe" IS NULL) = ("motifAnnulation" IS NULL)
    AND ("annuleLe" IS NULL) = ("annuleParId" IS NULL)
  );

ALTER TABLE "SeanceTp"
  ADD CONSTRAINT "SeanceTp_horaire_check" CHECK ("debut" >= 0 AND "debut" < "fin" AND "fin" <= 1440),
  ADD CONSTRAINT "SeanceTp_effectif_check" CHECK ("effectif" > 0),
  ADD CONSTRAINT "SeanceTp_annulation_check" CHECK (
    ("annuleeLe" IS NULL) = ("motifAnnulation" IS NULL)
    AND ("annuleeLe" IS NULL) = ("annuleeParId" IS NULL)
  );
