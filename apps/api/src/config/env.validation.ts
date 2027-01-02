import { readLoanRules } from '../bibliotheque/common/loan-rules.config';
import { listerAnomaliesConfigPrisma } from '../database/prisma/prisma.config';
import { listerAnomaliesConfigDocuments } from '../documents/documents.config';
import { listerAnomaliesConfigMoodle } from '../lms-moodle/moodle.config';
import { listerAnomaliesConfigOutbox } from '../outbox/outbox.config';
import { listerAnomaliesConfigLimitation } from '../limitation/limitation.config';
import { listerAnomaliesConfigObservabilite } from '../observabilite/observabilite.config';
import { listerAnomaliesConfigServeurHttp } from './serveur-http.config';
import { listerAnomaliesConfigCircuitNotes } from '../pedagogie/lot-notes/circuit-notes.config';
import { listerAnomaliesConfigReclamationsNotes } from '../pedagogie/reclamations-notes/reclamations-notes.config';
import { listerAnomaliesConfigCorrectionNotes } from '../pedagogie/correction-notes/correction-notes.config';
import { listerAnomaliesConfigResultats } from '../pedagogie/resultats-annuels/resultats-annuels.config';
import { listerAnomaliesConfigRegularite } from '../scolarite/regularity/regularite.config';
import { listerAnomaliesDelaiReprise } from '../auth/renouvellement.config';
import { listerAnomaliesConfigConges } from '../scolarite/conges/conges.config';
import { listerAnomaliesConfigAuthentificationDiplomes } from '../scolarite/authentification-diplomes/authentification-diplomes.config';
import { listerAnomaliesConfigSignalements } from '../scolarite/signalements/signalements.config';
import {
  listerAnomaliesConfigDocumentsOfficiels,
} from '../scolarite/documents-officiels/documents-officiels.config';
import { listerAnomaliesConfigImportParcoursup } from '../scolarite/import-parcoursup/import-parcoursup.config';
import { listerAnomaliesConfigInstallation } from '../scolarite/installation/installation.config';
import { listerAnomaliesConfigCopiesEmail } from '../notifications/copies-email/copies-email.config';
import { listerAnomaliesConfigDiffusions } from '../notifications/diffusions/diffusions.config';
import { listerAnomaliesConfigMessagerie } from '../messagerie/messagerie.config';
import { listerAnomaliesConfigCourrier } from '../courrier/courrier.config';
import { listerAnomaliesConfigProjetsActes } from '../courrier/projets-actes/projets-actes.config';
import { listerAnomaliesConfigEngagements } from '../finance/engagements/engagements.config';
import { listerAnomaliesConfigLiquidations } from '../finance/liquidations/liquidations.config';
import { listerAnomaliesConfigRecettes } from '../finance/recettes/recettes.config';
import { listerAnomaliesConfigMarches } from '../finance/marches/marches.config';
import { listerAnomaliesConfigAlertesAutomatiques } from '../alertes/alertes-automatiques.config';
import { listerAnomaliesConfigCircuits } from '../circuits/circuits.config';
import { listerAnomaliesConfigCertifications } from '../certifications/certifications.config';
import { listerAnomaliesConfigEditions } from '../editions/editions.config';
import { listerAnomaliesConfigMemoires } from '../memoires/memoires.config';
import { listerAnomaliesConfigTravaux } from '../travaux/travaux.config';
import { listerAnomaliesConfigEnergie } from '../energie/energie.config';
import { listerAnomaliesConfigLaboratoires } from '../laboratoires/laboratoires.config';
import { listerAnomaliesConfigAdmissionMaster } from '../admission-master/admission-master.config';
import { listerAnomaliesConfigEmploiDuTemps } from '../emploi-du-temps/emploi-du-temps.config';
import { listerAnomaliesConfigAbandon } from '../scolarite/abandon/abandon.config';

/**
 * Validation des variables d'environnement au démarrage de l'API.
 *
 * Deux familles de contrôles bloquants :
 * - **secrets et connexion** (règle `docs/REGLES_IMPLEMENTATION.md` § 5.4) :
 *   l'application refuse de démarrer en production si un secret est absent ou
 *   garde sa valeur d'exemple. Hors production, ces contrôles ne sont pas
 *   appliqués : les valeurs de repli de `configuration.ts` restent utilisables
 *   pour le développement et les tests ;
 * - **paramètres métier** (REGLES § 2.1) : les règles de prêt de la
 *   Bibliothèque (`BIBLIOTHEQUE_PRET_*`, voir
 *   `bibliotheque/common/loan-rules.config.ts`) sont contrôlées dans **tous**
 *   les environnements — une valeur mal saisie ne doit jamais être remplacée
 *   en silence par une valeur par défaut. Une variable absente ou vide garde
 *   la valeur par défaut ;
 * - **intégration Moodle** (`lms-moodle/moodle.config.ts`) : contrôlée dans
 *   tous les environnements ; `MOODLE_URL_PUBLIQUE` est obligatoire dès que
 *   `LMS_MOODLE_ACTIF=true` ;
 * - **accès à PostgreSQL** (`database/prisma/prisma.config.ts`) : pool, délais
 *   SQL et requêtes lentes, contrôlés dans tous les environnements ;
 * - **relais d'outbox et Redis** (`outbox/outbox.config.ts`) : contrôlés dans
 *   tous les environnements, pour la même raison que les règles de prêt ;
 * - **limitation des requêtes** (`limitation/limitation.config.ts`) : quotas,
 *   stockage des compteurs et proxys de confiance, contrôlés dans tous les
 *   environnements ;
 * - **journaux et suivi des requêtes**
 *   (`observabilite/observabilite.config.ts`) : contrôlés dans tous les
 *   environnements ;
 * - **rôles du circuit des notes** (`pedagogie/lot-notes/circuit-notes.config.ts`,
 *   N-03) : une variable `CIRCUIT_NOTES_ROLES_<ETAPE>` présente mais vide ou
 *   mal formée est refusée dans tous les environnements ;
 * - **période de réclamation des notes**
 *   (`pedagogie/reclamations-notes/reclamations-notes.config.ts`, N-05) :
 *   `NOTES_RECLAMATION_DUREE_JOURS`, si présente, doit être un entier de 1 à 90.
 * - **rôles de la correction des notes après publication**
 *   (`pedagogie/correction-notes/correction-notes.config.ts`, N-06) : même règle
 *   pour `CORRECTION_NOTES_ROLES_DEMANDE` et `CORRECTION_NOTES_ROLES_DECISION`.
 * - **documents générés** (`documents/documents.config.ts`, B-06a) :
 *   `DOCUMENTS_SERVICE_SECRET` est facultatif ; présent, il est refusé s'il
 *   contient un caractère de contrôle et, en production, s'il garde sa valeur
 *   d'exemple ou fait moins de 32 caractères.
 *
 * Le **stockage de fichiers** n'est volontairement PAS contrôlé ici : aucune
 * de ses variables (STORAGE_*, SUPABASE_*, S3_*) ne doit empêcher l'API de
 * démarrer, le fournisseur de stockage pouvant changer à tout moment. Ses
 * anomalies deviennent des avertissements journalisés au démarrage par
 * `StorageModule` (voir `storage/storage.config.ts`).
 *
 * Utilisée via l'option `validate` de `ConfigModule.forRoot` (app.module.ts).
 * Les messages d'erreur ne contiennent jamais la valeur des variables.
 */

/** Longueur minimale exigée pour un secret JWT en production. */
export const MIN_SECRET_LENGTH = 32;

/** Préfixe des valeurs d'exemple (`.env.example`, valeurs de repli). */
const PLACEHOLDER_PREFIX = 'CHANGE_ME';

const JWT_SECRET_KEYS = ['JWT_SECRET', 'JWT_REFRESH_SECRET'] as const;

function readString(config: Record<string, unknown>, key: string): string {
  const value = config[key];
  return typeof value === 'string' ? value.trim() : '';
}

/** Anomalies propres à la production : secrets JWT et connexion à la base. */
function listProductionIssues(config: Record<string, unknown>): string[] {
  const issues: string[] = [];

  for (const key of JWT_SECRET_KEYS) {
    const value = readString(config, key);
    if (value === '') {
      issues.push(`${key} : absent ou vide`);
    } else if (value.toUpperCase().startsWith(PLACEHOLDER_PREFIX)) {
      issues.push(`${key} : valeur d'exemple non remplacée`);
    } else if (value.length < MIN_SECRET_LENGTH) {
      issues.push(
        `${key} : trop court (minimum ${MIN_SECRET_LENGTH} caractères)`,
      );
    }
  }

  const secret = readString(config, 'JWT_SECRET');
  if (secret !== '' && secret === readString(config, 'JWT_REFRESH_SECRET')) {
    issues.push(
      'JWT_SECRET et JWT_REFRESH_SECRET : valeurs identiques (deux secrets distincts requis)',
    );
  }

  if (readString(config, 'DATABASE_URL') === '') {
    issues.push('DATABASE_URL : absent ou vide');
  }

  return issues;
}

/**
 * Retourne la liste des anomalies de configuration bloquantes (une entrée par
 * problème, sans jamais inclure la valeur d'une variable) : contrôles de
 * production si `NODE_ENV=production`, puis règles de prêt dans tous les
 * environnements. Liste vide si la configuration est conforme.
 */
export function listConfigIssues(config: Record<string, unknown>): string[] {
  const productionIssues =
    config.NODE_ENV === 'production' ? listProductionIssues(config) : [];
  return [
    ...productionIssues,
    ...readLoanRules(config).issues,
    ...listerAnomaliesConfigPrisma(config),
    ...listerAnomaliesConfigMoodle(config),
    ...listerAnomaliesConfigOutbox(config),
    ...listerAnomaliesConfigLimitation(config),
    ...listerAnomaliesConfigObservabilite(config),
    ...listerAnomaliesConfigServeurHttp(config),
    ...listerAnomaliesConfigCircuitNotes(config),
    ...listerAnomaliesConfigReclamationsNotes(config),
    ...listerAnomaliesConfigCorrectionNotes(config),
    ...listerAnomaliesConfigResultats(config),
    ...listerAnomaliesConfigDocuments(config),
    ...listerAnomaliesConfigRegularite(config),
    ...listerAnomaliesDelaiReprise(config),
    ...listerAnomaliesConfigConges(config),
    ...listerAnomaliesConfigSignalements(config),
    ...listerAnomaliesConfigDocumentsOfficiels(config),
    ...listerAnomaliesConfigAuthentificationDiplomes(config),
    ...listerAnomaliesConfigImportParcoursup(config),
    ...listerAnomaliesConfigInstallation(config),
    ...listerAnomaliesConfigDiffusions(config),
    ...listerAnomaliesConfigCopiesEmail(config),
    ...listerAnomaliesConfigMessagerie(config),
    ...listerAnomaliesConfigCourrier(config),
    ...listerAnomaliesConfigEngagements(config),
    ...listerAnomaliesConfigLiquidations(config),
    ...listerAnomaliesConfigRecettes(config),
    ...listerAnomaliesConfigMarches(config),
    ...listerAnomaliesConfigAlertesAutomatiques(config),
    ...listerAnomaliesConfigCircuits(config),
    ...listerAnomaliesConfigEditions(config),
    ...listerAnomaliesConfigCertifications(config),
    ...listerAnomaliesConfigLaboratoires(config),
    ...listerAnomaliesConfigMemoires(config),
    ...listerAnomaliesConfigTravaux(config),
    ...listerAnomaliesConfigEnergie(config),
    ...listerAnomaliesConfigEmploiDuTemps(config),
    ...listerAnomaliesConfigAdmissionMaster(config),
    ...listerAnomaliesConfigAbandon(config),
    ...listerAnomaliesConfigProjetsActes(config),
  ];
}

/**
 * Fonction `validate` de `ConfigModule.forRoot` : lève une erreur (ce qui
 * interrompt le démarrage) si la configuration n'est pas conforme ; sinon
 * renvoie la configuration inchangée.
 */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const issues = listConfigIssues(config);
  if (issues.length > 0) {
    const lines = [
      'Démarrage refusé : configuration non conforme.',
      ...issues.map((issue) => `  - ${issue}`),
    ];
    if (issues.some((issue) => issue.startsWith('JWT_'))) {
      lines.push(
        "Générer chaque secret avec : node -e \"console.log(require('crypto').randomBytes(64).toString('hex'))\"",
      );
    }
    throw new Error(lines.join('\n'));
  }
  return config;
}
