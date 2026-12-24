-- Diffusion des actes de la DG (chantier C-02) : diffusions d'un objet métier
-- (un acte) retrouvées par (entity, entityId).

-- CreateIndex
CREATE INDEX "Diffusion_entity_entityId_idx" ON "Diffusion"("entity", "entityId");

