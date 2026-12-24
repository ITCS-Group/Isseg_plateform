-- Correction de la contrainte de cohérence des preuves de paiement Parcoursup
-- (S-01b, migration 20261224150000_preuves_paiement_parcoursup).
--
-- La branche « en vigueur » comparait les copies d'unicité par « = » : une
-- comparaison avec NULL vaut NULL, et un CHECK qui vaut NULL est accepté. Une
-- preuve non annulée dont « referenceEnVigueur » ou « dossierEnVigueurId »
-- était NULL passait donc la contrainte, et échappait aux index uniques (une
-- seconde preuve en vigueur devenait possible sur le même reçu ou le même
-- dossier). « IS NOT DISTINCT FROM » ne renvoie jamais NULL ; les colonnes
-- comparées (« referenceRecu », « dossierId ») sont NOT NULL, donc la copie doit
-- être renseignée et égale.
--
-- Les lignes existantes sont toutes écrites par le service, qui renseigne
-- toujours les deux copies : la nouvelle contrainte est validée sans reprise
-- de données. Si une ligne incohérente existait, la migration échouerait ici
-- plutôt que de la laisser en place.

ALTER TABLE "PreuvePaiementParcoursup" DROP CONSTRAINT "PreuvePaiementParcoursup_etat_check";

ALTER TABLE "PreuvePaiementParcoursup" ADD CONSTRAINT "PreuvePaiementParcoursup_etat_check" CHECK (
  ("annuleeLe" IS NULL
    AND "referenceEnVigueur" IS NOT DISTINCT FROM "referenceRecu"
    AND "dossierEnVigueurId" IS NOT DISTINCT FROM "dossierId"
    AND "annuleeParId" IS NULL
    AND "motifAnnulation" IS NULL)
  OR
  ("annuleeLe" IS NOT NULL
    AND "referenceEnVigueur" IS NULL
    AND "dossierEnVigueurId" IS NULL
    AND "annuleeParId" IS NOT NULL
    AND "motifAnnulation" IS NOT NULL)
);
