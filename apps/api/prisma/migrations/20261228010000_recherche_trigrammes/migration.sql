-- Recherche d'étudiants par trigrammes (audit du 25/12/2026, P2.9).
-- Ajout d'index seulement : aucune donnée lue, modifiée ou supprimée.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- L'extension peut déjà exister dans un autre schéma que celui de
-- l'application (« extensions » sur Supabase), absent du search_path : la
-- classe d'opérateurs est donc nommée avec son schéma réel.
DO $$
DECLARE
  schema_trgm TEXT;
BEGIN
  SELECT n.nspname INTO STRICT schema_trgm
  FROM pg_extension e
  JOIN pg_namespace n ON n.oid = e.extnamespace
  WHERE e.extname = 'pg_trgm';

  EXECUTE format(
    'CREATE INDEX "Utilisateur_nom_prenom_idx" ON "Utilisateur" USING GIN ("nom" %1$I.gin_trgm_ops, "prenom" %1$I.gin_trgm_ops)',
    schema_trgm
  );
  EXECUTE format(
    'CREATE INDEX "Etudiant_matriculeUnique_ine_idx" ON "Etudiant" USING GIN ("matriculeUnique" %1$I.gin_trgm_ops, "ine" %1$I.gin_trgm_ops)',
    schema_trgm
  );
END
$$;
