-- Renouvellement de session sur réseau instable (audit du 25/12/2026, P1.3).
-- Colonnes facultatives : les sessions ouvertes avant la migration continuent.

ALTER TABLE "RefreshToken" ADD COLUMN "familleId" TEXT,
ADD COLUMN "remplaceLe" TIMESTAMP(3);

CREATE INDEX "RefreshToken_familleId_idx" ON "RefreshToken"("familleId");
