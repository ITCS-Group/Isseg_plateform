-- Pilote qui a écrit le contenu de chaque fichier (local, supabase ou s3) : la
-- lecture passe par ce pilote, pas par STORAGE_DRIVER.
--
-- Généré par `prisma migrate diff` (ADD COLUMN ... NOT NULL), complété à la
-- main pour être sans perte : la valeur par défaut temporaire 'local' remplit
-- les lignes existantes (aucun dépôt réel n'existe encore), puis elle est
-- retirée pour rejoindre le schéma (pas de @default : le service écrit le
-- pilote explicitement à chaque dépôt). Une base de test qui contiendrait des
-- dépôts faits avec STORAGE_DRIVER=supabase se corrige après coup par
-- UPDATE "FichierStocke" SET "pilote" = 'supabase' WHERE ... ;

-- AlterTable
ALTER TABLE "FichierStocke" ADD COLUMN     "pilote" TEXT NOT NULL DEFAULT 'local';
ALTER TABLE "FichierStocke" ALTER COLUMN "pilote" DROP DEFAULT;
