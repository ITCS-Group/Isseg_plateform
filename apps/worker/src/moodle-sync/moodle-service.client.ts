import { EN_TETE_SECRET_SERVICE } from './moodle-sync.constants';

/**
 * Appel d'une route de services/moodle-service et classement de la réponse
 * (contrat B-10a : `services/moodle-service/README.md`, « Erreurs et
 * comportement attendu du worker »).
 *
 * | Réponse                                   | Issue       | Effet dans BullMQ         |
 * |-------------------------------------------|-------------|---------------------------|
 * | 2xx avec un corps JSON                    | succès      | job terminé               |
 * | 503, autre 5xx, 408, 425, 429             | réessayable | erreur ordinaire, réessai |
 * | délai dépassé, erreur réseau              | réessayable | erreur ordinaire, réessai |
 * | 2xx ou autre réponse au corps illisible   | réessayable | erreur ordinaire, réessai |
 * | 422 `DEPENDANCE_ABSENTE`                  | réessayable | erreur ordinaire, réessai |
 * | 422 `MOODLE_REJET`, autre 422             | définitive  | `UnrecoverableError`      |
 * | 400 (contrat), 401 (secret)               | définitive  | `UnrecoverableError`      |
 * | 3xx (redirection), autre 4xx              | définitive  | `UnrecoverableError`      |
 *
 * Toutes les routes du microservice sont idempotentes : rejouer un appel
 * dont la réponse s'est perdue (délai dépassé) ne crée pas de doublon.
 *
 * Données personnelles : le corps des réponses d'erreur n'est jamais recopié.
 * Seuls des champs de forme contrôlée en sont extraits (`operation`, `error`,
 * `dependance`, `code` Moodle) ; le `message` du microservice peut citer un
 * e-mail ou un nom (ex. compte déjà pris) et n'est donc jamais lu.
 */

export type MotifReessayable =
  | 'moodle_indisponible'
  | 'erreur_serveur'
  | 'surcharge'
  | 'dependance_absente'
  | 'delai_depasse'
  | 'erreur_reseau'
  | 'reponse_illisible';

export type MotifDefinitif =
  | 'contrat_non_respecte'
  | 'secret_refuse'
  | 'rejet_moodle'
  | 'rejet_inattendu'
  | 'redirection'
  | 'http_inattendu';

export type ResultatAppel =
  | { issue: 'succes'; statut: number; operation: string }
  | {
      issue: 'reessayable';
      motif: MotifReessayable;
      statut?: number;
      /** Dépendance absente (`CATEGORIE`, `COURS`, `UTILISATEUR`). */
      dependance?: string;
      /** Code d'erreur réseau de Node (ex. `ECONNREFUSED`). */
      code?: string;
    }
  | {
      issue: 'definitive';
      motif: MotifDefinitif;
      statut?: number;
      /** `errorcode` Moodle d'un 422 `MOODLE_REJET`. */
      code?: string;
    };

export interface OptionsAppelMoodleService {
  urlService: string;
  secret: string;
  delaiExpirationMs: number;
  /** Remplaçable en test : aucun appel réseau réel dans les tests. */
  fetch?: typeof fetch;
}

const DEPENDANCES = new Set(['CATEGORIE', 'COURS', 'UTILISATEUR']);
/** `operation` renvoyée par le microservice (ex. `CREE`, `DEJA_ABSENT`). */
const MOTIF_OPERATION = /^[A-Z_]{1,40}$/;
/** `errorcode` Moodle (ex. `shortnametaken`, `invalidparameter`). */
const MOTIF_CODE_MOODLE = /^[A-Za-z0-9_.:-]{1,64}$/;
/** Code d'erreur système de Node (ex. `ECONNREFUSED`, `UND_ERR_SOCKET`). */
const MOTIF_CODE_RESEAU = /^[A-Z0-9_]{1,40}$/;

function lireObjetJson(corps: string): Record<string, unknown> | undefined {
  try {
    const valeur: unknown = JSON.parse(corps);
    return typeof valeur === 'object' &&
      valeur !== null &&
      !Array.isArray(valeur)
      ? (valeur as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function champConforme(
  objet: Record<string, unknown> | undefined,
  champ: string,
  motif: RegExp,
): string | undefined {
  const valeur = objet?.[champ];
  return typeof valeur === 'string' && motif.test(valeur) ? valeur : undefined;
}

/** Classe une réponse HTTP du microservice d'après son statut et son corps. */
export function classerReponse(statut: number, corps: string): ResultatAppel {
  const objet = lireObjetJson(corps);

  if (statut >= 200 && statut < 300) {
    if (!objet) {
      // Le microservice répond toujours en JSON : une page HTML (portail
      // captif, proxy) signifie que l'appel ne l'a pas atteint.
      return { issue: 'reessayable', motif: 'reponse_illisible', statut };
    }
    return {
      issue: 'succes',
      statut,
      operation:
        champConforme(objet, 'operation', MOTIF_OPERATION) ?? 'inconnue',
    };
  }
  if (statut >= 300 && statut < 400) {
    // Redirections non suivies (`redirect: 'manual'`) : le secret ne doit
    // jamais être renvoyé vers une autre adresse.
    return { issue: 'definitive', motif: 'redirection', statut };
  }
  if (statut === 400) {
    return { issue: 'definitive', motif: 'contrat_non_respecte', statut };
  }
  if (statut === 401) {
    return { issue: 'definitive', motif: 'secret_refuse', statut };
  }
  if (statut === 422) {
    const erreur = objet?.error;
    if (erreur === 'DEPENDANCE_ABSENTE') {
      const dependance = objet?.dependance;
      return {
        issue: 'reessayable',
        motif: 'dependance_absente',
        statut,
        ...(typeof dependance === 'string' && DEPENDANCES.has(dependance)
          ? { dependance }
          : {}),
      };
    }
    if (erreur === 'MOODLE_REJET') {
      const code = champConforme(objet, 'code', MOTIF_CODE_MOODLE);
      return {
        issue: 'definitive',
        motif: 'rejet_moodle',
        statut,
        ...(code !== undefined ? { code } : {}),
      };
    }
    return { issue: 'definitive', motif: 'rejet_inattendu', statut };
  }
  if (statut === 408 || statut === 425 || statut === 429) {
    return { issue: 'reessayable', motif: 'surcharge', statut };
  }
  if (statut >= 400 && statut < 500) {
    return { issue: 'definitive', motif: 'http_inattendu', statut };
  }
  if (statut === 503) {
    return { issue: 'reessayable', motif: 'moodle_indisponible', statut };
  }
  if (statut >= 500 && statut < 600) {
    return { issue: 'reessayable', motif: 'erreur_serveur', statut };
  }
  return { issue: 'reessayable', motif: 'reponse_illisible', statut };
}

/**
 * Classe une erreur levée par `fetch` (aucune réponse HTTP). Ne lit jamais
 * le message de l'erreur : seuls son nom et un code de forme sûre comptent.
 */
export function classerErreurAppel(erreur: unknown): ResultatAppel {
  const champs = (
    typeof erreur === 'object' && erreur !== null ? erreur : {}
  ) as { name?: unknown; code?: unknown; cause?: { code?: unknown } };

  if (champs.name === 'TimeoutError') {
    return { issue: 'reessayable', motif: 'delai_depasse' };
  }
  const brut = champs.cause?.code ?? champs.code;
  const code =
    typeof brut === 'string' && MOTIF_CODE_RESEAU.test(brut) ? brut : undefined;
  return {
    issue: 'reessayable',
    motif: 'erreur_reseau',
    ...(code !== undefined ? { code } : {}),
  };
}

/**
 * Appelle `POST <urlService><route>` avec le payload tel quel comme corps
 * JSON et le secret dans l'en-tête `X-Service-Token`. Le délai d'expiration
 * (`AbortSignal.timeout`) couvre la connexion, l'envoi et la lecture
 * complète de la réponse. Ne lève jamais : renvoie un résultat classé.
 */
export async function appelerMoodleService(
  route: string,
  payload: Record<string, unknown>,
  options: OptionsAppelMoodleService,
): Promise<ResultatAppel> {
  const appeler = options.fetch ?? fetch;
  try {
    const reponse = await appeler(`${options.urlService}${route}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        [EN_TETE_SECRET_SERVICE]: options.secret,
      },
      body: JSON.stringify(payload),
      redirect: 'manual',
      signal: AbortSignal.timeout(options.delaiExpirationMs),
    });
    const corps = await reponse.text();
    return classerReponse(reponse.status, corps);
  } catch (erreur) {
    return classerErreurAppel(erreur);
  }
}

/** Détails sûrs d'un résultat, au format `cle=valeur`, pour les journaux. */
export function detailsResultat(resultat: ResultatAppel): string {
  const elements = [
    `statut=${resultat.statut ?? 'aucun'}`,
    ...(resultat.issue === 'succes'
      ? [`operation=${resultat.operation}`]
      : [`motif=${resultat.motif}`]),
    ...(resultat.issue === 'reessayable' && resultat.dependance
      ? [`dependance=${resultat.dependance}`]
      : []),
    ...(resultat.issue !== 'succes' && resultat.code
      ? [`code=${resultat.code}`]
      : []),
  ];
  return elements.join(' ');
}

/**
 * Message de l'erreur levée vers BullMQ, conservé dans Redis
 * (`failedReason`) : construit ici, sans donnée personnelle ni secret.
 */
export function messageEchec(
  resultat: Exclude<ResultatAppel, { issue: 'succes' }>,
  route: string,
  delaiExpirationMs: number,
): string {
  const http =
    resultat.statut !== undefined ? ` (HTTP ${resultat.statut})` : '';
  const reessai = ' : nouvelle tentative automatique';
  switch (resultat.motif) {
    case 'moodle_indisponible':
      return `Moodle indisponible selon moodle-service${http} sur ${route}${reessai}`;
    case 'erreur_serveur':
      return `Erreur de moodle-service${http} sur ${route}${reessai}`;
    case 'surcharge':
      return `moodle-service momentanément surchargé${http} sur ${route}${reessai}`;
    case 'dependance_absente':
      return `Dépendance absente dans Moodle (${resultat.dependance ?? 'inconnue'}) pour ${route} : nouvelle tentative automatique, le temps que l'événement de la dépendance soit traité`;
    case 'delai_depasse':
      return `Délai d'expiration dépassé (${delaiExpirationMs} ms) lors de l'appel ${route}${reessai}`;
    case 'erreur_reseau':
      return `Erreur réseau (${resultat.code ?? 'code inconnu'}) lors de l'appel ${route}${reessai}`;
    case 'reponse_illisible':
      return `Réponse illisible${http} sur ${route} (corps non JSON : proxy ou portail intermédiaire ?)${reessai}`;
    case 'contrat_non_respecte':
      return `Corps refusé par moodle-service${http} sur ${route} : le payload de l'événement ne respecte pas le contrat de la route, à corriger côté producteur (apps/api, lms-moodle)`;
    case 'secret_refuse':
      return `Secret de service refusé par moodle-service${http} : MOODLE_SERVICE_SECRET doit avoir la même valeur dans apps/worker et services/moodle-service`;
    case 'rejet_moodle':
      return `Moodle a rejeté l'opération ${route}${http}, code=${resultat.code ?? 'inconnu'} : corriger la cause dans Moodle ou dans l'ISSEG, puis rejouer le job`;
    case 'rejet_inattendu':
      return `Réponse 422 inattendue de moodle-service sur ${route} : vérifier la version du microservice`;
    case 'redirection':
      return `Redirection inattendue${http} sur ${route} : vérifier MOODLE_SERVICE_URL (redirection non suivie)`;
    case 'http_inattendu':
      return `Réponse inattendue de moodle-service${http} sur ${route} : vérifier MOODLE_SERVICE_URL`;
  }
}
