-- Requêtes informatiques : auteur et date de la prise en charge, technicien à
-- qui la requête est confiée. Colonnes facultatives : les requêtes existantes
-- ne sont pas modifiées.
ALTER TABLE "Requete"
  ADD COLUMN "priseEnChargeParId" TEXT,
  ADD COLUMN "priseEnChargeLe" TIMESTAMP(3),
  ADD COLUMN "technicienId" TEXT;

CREATE INDEX "Requete_technicienId_idx" ON "Requete"("technicienId");

ALTER TABLE "Requete" ADD CONSTRAINT "Requete_priseEnChargeParId_fkey"
  FOREIGN KEY ("priseEnChargeParId") REFERENCES "Utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Requete" ADD CONSTRAINT "Requete_technicienId_fkey"
  FOREIGN KEY ("technicienId") REFERENCES "Technicien"("id") ON DELETE SET NULL ON UPDATE CASCADE;
