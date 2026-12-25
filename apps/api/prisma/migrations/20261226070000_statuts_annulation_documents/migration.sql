-- Annulation des documents officiels et des diplômes déjà numérotés (S-05c) :
-- nouvelles valeurs d'énumération seulement. PostgreSQL n'accepte une valeur
-- ajoutée qu'après validation de la transaction : les colonnes et contraintes
-- qui l'utilisent sont dans la migration suivante.

-- AlterEnum
ALTER TYPE "StatutDemandeDocument" ADD VALUE 'ANNULEE';

-- AlterEnum
ALTER TYPE "ActionDemandeDocument" ADD VALUE 'ANNULATION';

-- AlterEnum
ALTER TYPE "StatutDiplome" ADD VALUE 'ANNULE';

-- AlterEnum
ALTER TYPE "ActionDiplome" ADD VALUE 'ANNULATION';
