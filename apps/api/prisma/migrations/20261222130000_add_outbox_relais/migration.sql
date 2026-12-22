-- Relais d'outbox (chantier B-05a) : colonnes de planification et de
-- réservation des événements. Migration additive, sans perte : les
-- événements existants reçoivent "availableAt" = date de la migration et
-- sont donc immédiatement disponibles pour le relais.

-- AlterTable
ALTER TABLE "OutboxEvent" ADD COLUMN     "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "lockedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "OutboxEvent_status_availableAt_idx" ON "OutboxEvent"("status", "availableAt");
