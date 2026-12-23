import { EN_TETE_SECRET_SERVICE } from './documents-pdf.constants';

/**
 * Appels des routes internes de l'API pour les documents (contrat B-06a,
 * `apps/api/src/documents/documents-interne.controller.ts`) et classement
 * des réponses.
 *
 * | Réponse                                   | Issue       | Effet dans le job               |
 * |-------------------------------------------|-------------|---------------------------------|
 * | 2xx avec un corps JSON conforme           | succès      | étape suivante                  |
 * | 503, autre 5xx, 408, 425, 429             | réessayable | erreur ordinaire, réessai       |
 * | délai dépassé, erreur réseau              | réessayable | erreur ordinaire, réessai       |
 * | 2xx au corps illisible (proxy, portail)   | réessayable | erreur ordinaire, réessai       |
 * | 409 (document plus en attente d'un PDF)   | conflit     | job terminé sans rien faire     |
 * | 404 (document inconnu)                    | définitive  | `UnrecoverableError`            |
 * | 401 (secret), 400, 413, 415, autre 4xx    | définitive  | échec signalé, `UnrecoverableError` |
 * | 3xx (redirection non suivie)              | définitive  | échec signalé, `UnrecoverableError` |
 *
 * Toutes ces routes sont idempotentes côté API (machine d'états du
 * document) : rejouer un appel dont la réponse s'est perdue est sans effet.
 * Le corps des réponses d'erreur n'est jamais recopié dans les journaux.
 */

export type MotifReessayable =
  | 'api_indisponible'
  | 'erreur_serveur'
  | 'surcharge'
  | 'delai_depasse'
  | 'erreur_reseau'
  | 'reponse_illisible';

export type MotifDefinitif =
  | 'document_introuvable'
  | 'secret_refuse'
  | 'requete_refusee'
  | 'reponse_non_conforme'
  | 'redirection';

export type ResultatAppel<T> =
  | { issue: 'succes'; statut: number; valeur: T }
  | { issue: 'conflit'; statut: number }
  | { issue: 'reessayable'; motif: MotifReessayable; statut?: number; code?: string }
  | { issue: 'definitive'; motif: MotifDefinitif; statut?: number };

export type EchecAppel = Exclude<ResultatAppel<unknown>, { issue: 'succes' } | { issue: 'conflit' }>;

export type StatutDocument = 'DEMANDE' | 'GENERE' | 'ECHEC';

/** Réponse de `GET /interne/documents/:id/contenu`. */
export interface ContenuDocument {
  id: string;
  numero: string;
  modele: string;
  statut: StatutDocument;
  jetonVerification: string;
  demandeLe: Date;
  /** Données du modèle ; null si le document n'est plus à générer. */
  donnees: Record<string, unknown> | null;
}

export interface OptionsApiDocuments {
  urlApi: string;
  secret: string;
  delaiExpirationMs: number;
  /** Remplaçable en test : aucun appel réseau réel dans les tests. */
  fetch?: typeof fetch;
}

const STATUTS = new Set<string>(['DEMANDE', 'GENERE', 'ECHEC']);
/** Code d'erreur système de Node (ex. `ECONNREFUSED`, `UND_ERR_SOCKET`). */
const MOTIF_CODE_RESEAU = /^[A-Z0-9_]{1,40}$/;

function estObjet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur);
}

function lireObjetJson(corps: string): Record<string, unknown> | undefined {
  try {
    const valeur: unknown = JSON.parse(corps);
    return estObjet(valeur) ? valeur : undefined;
  } catch {
    return undefined;
  }
}

/** Classe une réponse HTTP d'après son statut ; le corps 2xx est lu par `lire`. */
export function classerReponse<T>(
  statut: number,
  corps: string,
  lire: (objet: Record<string, unknown>) => T | undefined,
): ResultatAppel<T> {
  if (statut >= 200 && statut < 300) {
    const objet = lireObjetJson(corps);
    if (!objet) return { issue: 'reessayable', motif: 'reponse_illisible', statut };
    const valeur = lire(objet);
    if (valeur === undefined) return { issue: 'definitive', motif: 'reponse_non_conforme', statut };
    return { issue: 'succes', statut, valeur };
  }
  if (statut >= 300 && statut < 400) {
    // Redirections non suivies (`redirect: 'manual'`) : le secret ne doit
    // jamais être renvoyé vers une autre adresse.
    return { issue: 'definitive', motif: 'redirection', statut };
  }
  if (statut === 409) return { issue: 'conflit', statut };
  if (statut === 404) return { issue: 'definitive', motif: 'document_introuvable', statut };
  if (statut === 401) return { issue: 'definitive', motif: 'secret_refuse', statut };
  if (statut === 408 || statut === 425 || statut === 429) {
    return { issue: 'reessayable', motif: 'surcharge', statut };
  }
  if (statut >= 400 && statut < 500) return { issue: 'definitive', motif: 'requete_refusee', statut };
  if (statut === 503) return { issue: 'reessayable', motif: 'api_indisponible', statut };
  if (statut >= 500 && statut < 600) return { issue: 'reessayable', motif: 'erreur_serveur', statut };
  return { issue: 'reessayable', motif: 'reponse_illisible', statut };
}

/**
 * Classe une erreur levée par `fetch` (aucune réponse HTTP). Ne lit jamais
 * le message de l'erreur : seuls son nom et un code de forme sûre comptent.
 */
export function classerErreurAppel(erreur: unknown): EchecAppel {
  const champs = (estObjet(erreur) || erreur instanceof Error ? erreur : {}) as {
    name?: unknown;
    code?: unknown;
    cause?: { code?: unknown };
  };
  if (champs.name === 'TimeoutError') return { issue: 'reessayable', motif: 'delai_depasse' };
  const brut = champs.cause?.code ?? champs.code;
  const code = typeof brut === 'string' && MOTIF_CODE_RESEAU.test(brut) ? brut : undefined;
  return { issue: 'reessayable', motif: 'erreur_reseau', ...(code !== undefined ? { code } : {}) };
}

/** Contrôle la forme du contenu renvoyé par l'API. */
export function lireContenuDocument(objet: Record<string, unknown>): ContenuDocument | undefined {
  const { id, numero, modele, statut, jetonVerification, demandeLe, donnees } = objet;
  const date = typeof demandeLe === 'string' ? new Date(demandeLe) : undefined;
  if (
    typeof id !== 'string' ||
    typeof numero !== 'string' ||
    typeof modele !== 'string' ||
    typeof statut !== 'string' ||
    !STATUTS.has(statut) ||
    typeof jetonVerification !== 'string' ||
    !date ||
    Number.isNaN(date.getTime()) ||
    !(donnees === null || estObjet(donnees))
  ) {
    return undefined;
  }
  return {
    id,
    numero,
    modele,
    statut: statut as StatutDocument,
    jetonVerification,
    demandeLe: date,
    donnees,
  };
}

/** Réponse des routes `fichier` et `echec` : seul le statut final est lu. */
function lireStatut(objet: Record<string, unknown>): StatutDocument | undefined {
  return typeof objet.statut === 'string' && STATUTS.has(objet.statut)
    ? (objet.statut as StatutDocument)
    : undefined;
}

async function appeler<T>(
  chemin: string,
  init: RequestInit,
  options: OptionsApiDocuments,
  lire: (objet: Record<string, unknown>) => T | undefined,
): Promise<ResultatAppel<T>> {
  const fetchEffectif = options.fetch ?? fetch;
  try {
    const reponse = await fetchEffectif(`${options.urlApi}${chemin}`, {
      ...init,
      headers: { Accept: 'application/json', [EN_TETE_SECRET_SERVICE]: options.secret, ...init.headers },
      redirect: 'manual',
      // Couvre la connexion, l'envoi et la lecture complète de la réponse.
      signal: AbortSignal.timeout(options.delaiExpirationMs),
    });
    const corps = await reponse.text();
    return classerReponse(reponse.status, corps, lire);
  } catch (erreur) {
    return classerErreurAppel(erreur);
  }
}

function cheminDocument(documentId: string, suffixe: string): string {
  return `/interne/documents/${encodeURIComponent(documentId)}/${suffixe}`;
}

/** `GET /interne/documents/:id/contenu`. Ne lève jamais. */
export function lireContenu(
  documentId: string,
  options: OptionsApiDocuments,
): Promise<ResultatAppel<ContenuDocument>> {
  return appeler(cheminDocument(documentId, 'contenu'), { method: 'GET' }, options, lireContenuDocument);
}

/** `POST /interne/documents/:id/fichier` (multipart `fichier` + `sha256`). Ne lève jamais. */
export function deposerPdf(
  documentId: string,
  pdf: Buffer,
  sha256: string,
  nomFichier: string,
  options: OptionsApiDocuments,
): Promise<ResultatAppel<StatutDocument>> {
  const formulaire = new FormData();
  formulaire.append('sha256', sha256);
  formulaire.append('fichier', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), nomFichier);
  return appeler(
    cheminDocument(documentId, 'fichier'),
    { method: 'POST', body: formulaire },
    options,
    lireStatut,
  );
}

/** `POST /interne/documents/:id/echec`. Ne lève jamais. */
export function signalerEchec(
  documentId: string,
  motif: string,
  options: OptionsApiDocuments,
): Promise<ResultatAppel<StatutDocument>> {
  return appeler(
    cheminDocument(documentId, 'echec'),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ motif: motif.slice(0, 500) }),
    },
    options,
    lireStatut,
  );
}

/** Détails sûrs d'un résultat, au format `cle=valeur`, pour les journaux. */
export function detailsResultat(resultat: ResultatAppel<unknown>): string {
  const elements = [`statut=${resultat.statut ?? 'aucun'}`];
  if (resultat.issue === 'reessayable' || resultat.issue === 'definitive') {
    elements.push(`motif=${resultat.motif}`);
  }
  if (resultat.issue === 'reessayable' && resultat.code) elements.push(`code=${resultat.code}`);
  return elements.join(' ');
}

/**
 * Message d'un échec d'appel, conservé par BullMQ (`failedReason`) et
 * transmis à l'API comme motif d'échec : sans donnée personnelle ni secret.
 */
export function messageEchec(resultat: EchecAppel, etape: string, delaiExpirationMs: number): string {
  const http = resultat.statut !== undefined ? ` (HTTP ${resultat.statut})` : '';
  switch (resultat.motif) {
    case 'api_indisponible':
      return `API indisponible${http} à l'étape ${etape}`;
    case 'erreur_serveur':
      return `Erreur de l'API${http} à l'étape ${etape}`;
    case 'surcharge':
      return `API momentanément surchargée${http} à l'étape ${etape}`;
    case 'delai_depasse':
      return `Délai d'expiration dépassé (${delaiExpirationMs} ms) à l'étape ${etape}`;
    case 'erreur_reseau':
      return `Erreur réseau (${resultat.code ?? 'code inconnu'}) à l'étape ${etape}`;
    case 'reponse_illisible':
      return `Réponse illisible${http} à l'étape ${etape} (corps non JSON : proxy ou portail intermédiaire ?)`;
    case 'document_introuvable':
      return `Document introuvable${http} à l'étape ${etape}`;
    case 'secret_refuse':
      return `Secret de service refusé${http} : DOCUMENTS_SERVICE_SECRET doit avoir la même valeur dans apps/api et apps/worker`;
    case 'requete_refusee':
      return `Requête refusée par l'API${http} à l'étape ${etape}`;
    case 'reponse_non_conforme':
      return `Réponse non conforme au contrat${http} à l'étape ${etape} : vérifier la version de l'API`;
    case 'redirection':
      return `Redirection inattendue${http} à l'étape ${etape} : vérifier DOCUMENTS_API_URL`;
  }
}
