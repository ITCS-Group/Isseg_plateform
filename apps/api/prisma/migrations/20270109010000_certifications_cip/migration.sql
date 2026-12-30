-- CreateTable
CREATE TABLE "SessionCertifiante" (
    "id" TEXT NOT NULL,
    "intitule" TEXT NOT NULL,
    "dateDebut" DATE NOT NULL,
    "dateFin" DATE NOT NULL,
    "assiduiteMinimum" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SessionCertifiante_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JourneeCertification" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JourneeCertification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ParticipantCertification" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "prenom" TEXT NOT NULL,
    "dateNaissance" DATE NOT NULL,
    "telephone" TEXT,
    "email" TEXT,
    "etablissement" TEXT,
    "cle" TEXT NOT NULL,
    "reussi" BOOLEAN,
    "motif" TEXT,
    "decideLe" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParticipantCertification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PresenceCertification" (
    "journeeId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "present" BOOLEAN NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PresenceCertification_pkey" PRIMARY KEY ("journeeId","participantId")
);

-- CreateIndex
CREATE INDEX "SessionCertifiante_dateDebut_idx" ON "SessionCertifiante"("dateDebut");

-- CreateIndex
CREATE UNIQUE INDEX "JourneeCertification_sessionId_date_key" ON "JourneeCertification"("sessionId", "date");

-- CreateIndex
CREATE INDEX "ParticipantCertification_sessionId_nom_prenom_idx" ON "ParticipantCertification"("sessionId", "nom", "prenom");

-- CreateIndex
CREATE UNIQUE INDEX "ParticipantCertification_sessionId_cle_key" ON "ParticipantCertification"("sessionId", "cle");

-- CreateIndex
CREATE INDEX "PresenceCertification_participantId_idx" ON "PresenceCertification"("participantId");

-- AddForeignKey
ALTER TABLE "JourneeCertification" ADD CONSTRAINT "JourneeCertification_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "SessionCertifiante"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ParticipantCertification" ADD CONSTRAINT "ParticipantCertification_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "SessionCertifiante"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PresenceCertification" ADD CONSTRAINT "PresenceCertification_journeeId_fkey" FOREIGN KEY ("journeeId") REFERENCES "JourneeCertification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PresenceCertification" ADD CONSTRAINT "PresenceCertification_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "ParticipantCertification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Contrôles que Prisma ne sait pas décrire
ALTER TABLE "SessionCertifiante"
  ADD CONSTRAINT "SessionCertifiante_dates_check" CHECK ("dateDebut" <= "dateFin"),
  ADD CONSTRAINT "SessionCertifiante_assiduite_check" CHECK ("assiduiteMinimum" BETWEEN 1 AND 100);

-- Un résultat et sa date vont ensemble ; un échec porte son motif, et lui seul.
ALTER TABLE "ParticipantCertification"
  ADD CONSTRAINT "ParticipantCertification_resultat_check" CHECK (
    ("reussi" IS NULL) = ("decideLe" IS NULL)
    AND ("motif" IS NOT NULL) = ("reussi" IS NOT DISTINCT FROM false)
  );
