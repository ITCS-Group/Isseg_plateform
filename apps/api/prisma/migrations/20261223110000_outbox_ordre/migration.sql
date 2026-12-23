-- Ordre de publication strict des événements d'outbox : une séquence attribue
-- à chaque événement un numéro à l'insertion, que le relais suit à la place de
-- `createdAt` (dont la valeur par défaut est la même pour tous les événements
-- d'une transaction).

-- AlterTable
ALTER TABLE "OutboxEvent" ADD COLUMN     "ordre" SERIAL NOT NULL;

-- Les lignes existantes reçoivent leur numéro dans l'ordre physique de la
-- table : on le recale sur l'ordre d'écriture connu (createdAt, puis id), pour
-- que les événements encore en attente partent dans le bon ordre.
UPDATE "OutboxEvent" AS e
SET "ordre" = r.rang
FROM (
  SELECT "id", ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, "id" ASC) AS rang
  FROM "OutboxEvent"
) AS r
WHERE e."id" = r."id";

SELECT setval(
  pg_get_serial_sequence('"OutboxEvent"', 'ordre'),
  COALESCE((SELECT MAX("ordre") FROM "OutboxEvent"), 0) + 1,
  false
);

-- CreateIndex
CREATE INDEX "OutboxEvent_status_ordre_idx" ON "OutboxEvent"("status", "ordre");
