-- Bibliothèque : garde-fous en base contre les appels simultanés.
--
-- Aucune donnée n'est modifiée ni supprimée.
--
-- 1. Une seule réservation EN_ATTENTE par abonné et par ouvrage. Index partiel :
--    les réservations honorées, annulées ou expirées restent libres. Prisma ne
--    sait pas décrire un index partiel, il n'existe donc que dans cette migration.
--
--    Des doublons déjà présents ne sont NI supprimés NI fusionnés : la migration
--    s'arrête, sans rien changer, et la Bibliothèque tranche. Pour les lister :
--
--      SELECT "abonneId", "ouvrageId", count(*), array_agg("id" ORDER BY "dateReservation")
--      FROM "Reservation" WHERE "statut" = 'EN_ATTENTE'
--      GROUP BY 1, 2 HAVING count(*) > 1;
--
--    Une fois le tri fait : `prisma migrate resolve --rolled-back
--    20261227010000_bibliotheque_concurrence`, puis `prisma migrate deploy`.
DO $$
DECLARE
  doublons integer;
BEGIN
  SELECT count(*) INTO doublons FROM (
    SELECT 1 FROM "Reservation" WHERE "statut" = 'EN_ATTENTE'
    GROUP BY "abonneId", "ouvrageId" HAVING count(*) > 1
  ) d;
  IF doublons > 0 THEN
    RAISE EXCEPTION 'Réservations en attente en double : % couple(s) abonné/ouvrage. À trier avec la Bibliothèque avant de relancer (voir le commentaire de la migration).', doublons;
  END IF;
END $$;

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_abonneId_ouvrageId_en_attente_key"
  ON "Reservation"("abonneId", "ouvrageId") WHERE "statut" = 'EN_ATTENTE';

-- 2. Stock toujours compris entre 0 et le nombre d'exemplaires. NOT VALID : la
--    règle vaut pour toute écriture à venir, sans refuser la migration si une
--    ancienne ligne est incohérente.
ALTER TABLE "Ouvrage" ADD CONSTRAINT "Ouvrage_exemplairesDisponibles_check"
  CHECK ("exemplairesDisponibles" >= 0 AND "exemplairesDisponibles" <= "nombreExemplaires") NOT VALID;
