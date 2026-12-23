-- Rattrapage : inscription de l'année des dossiers déjà INSCRIT.
--
-- Jusqu'ici, la validation d'un dossier (INSCRIT) ne créait pas la ligne
-- "Inscription" (rattachement de l'étudiant à sa classe pour l'année), dont
-- partent la régularité, les notes et les relevés. La transition la crée
-- désormais ; cette migration crée celles qui manquent, dans la classe du
-- dossier, datées de sa validation. L'inscription est inactive si un abandon
-- sans reprise accordée existe sur l'année (même règle que le module
-- d'abandon). Aucune ligne existante n'est modifiée : une inscription déjà
-- présente pour le même étudiant et la même année est laissée telle quelle.
INSERT INTO "Inscription" ("id", "etudiantId", "classeId", "anneeId", "dateInscription", "estActive", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  d."etudiantId",
  d."classeId",
  d."anneeId",
  COALESCE(d."dateValidation", d."updatedAt"),
  NOT EXISTS (
    SELECT 1 FROM "Abandon" a
    WHERE a."etudiantId" = d."etudiantId"
      AND a."anneeId" = d."anneeId"
      AND a."statut" <> 'REPRISE_ACCORDEE'
  ),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "DossierInscription" d
WHERE d."statutDossier" = 'INSCRIT'
  AND NOT EXISTS (
    SELECT 1 FROM "Inscription" i
    WHERE i."etudiantId" = d."etudiantId" AND i."anneeId" = d."anneeId"
  );
