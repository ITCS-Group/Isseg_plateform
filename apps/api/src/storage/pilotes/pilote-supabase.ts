import { Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  CONSEIL_CLE_SUPABASE,
  type ConfigSupabaseStockage,
  type NomPiloteStockage,
} from '../storage.config';
import {
  type AccesContenu,
  ContenuIntrouvableError,
  MESSAGE_ACCES_REFUSE,
  MESSAGE_INDISPONIBLE,
  type OptionsOuverture,
  type PiloteStockage,
  verifierCle,
} from './pilote-stockage';

/** Longueur maximale d'un extrait de réponse d'erreur conservé dans les journaux. */
const EXTRAIT_MAX = 200;

/** Statuts d'un refus d'autorisation, en HTTP ou dans le corps (`statusCode`). */
const STATUTS_REFUS = new Set(['401', '403']);

/** Libellés de refus que Supabase renvoie parfois sous un HTTP 400. */
const MOTIF_REFUS = /row-level security|AccessDenied/i;

/**
 * Refus d'autorisation de Supabase : HTTP 401/403, ou (selon les versions du
 * service) un autre statut 4xx dont le corps porte `statusCode` 401/403 ou un
 * libellé de refus (« new row violates row-level security policy »,
 * « AccessDenied »). Typiquement : clé publique au lieu de la clé secrète.
 */
export function estRefusAutorisation(statut: number, corps: string): boolean {
  if (STATUTS_REFUS.has(String(statut))) return true;
  if (statut < 400 || statut >= 500) return false;
  let statutCorps: unknown;
  try {
    statutCorps = (JSON.parse(corps) as { statusCode?: unknown } | null)?.statusCode;
  } catch {
    statutCorps = undefined;
  }
  return STATUTS_REFUS.has(String(statutCorps)) || MOTIF_REFUS.test(corps);
}

/**
 * Pilote « Supabase Storage », par l'API REST du service (`fetch` natif,
 * aucune dépendance ajoutée).
 *
 * - Chaque appel porte un délai d'expiration explicite
 *   (STORAGE_DELAI_EXPIRATION_MS) : une liaison lente ou coupée fait échouer
 *   la requête proprement (503), jamais d'attente indéfinie.
 * - Aucun réessai automatique : le client redépose (contraintes réseau,
 *   `.claude/CLAUDE.md` ; un réessai côté serveur retiendrait 10 Mo en mémoire).
 * - La clé `service_role` ne sort que dans les en-têtes vers Supabase : elle
 *   n'est jamais journalisée, et les URL signées renvoyées au client ne la
 *   contiennent pas.
 * - Lecture : URL signée de courte durée (STORAGE_URL_SIGNEE_DUREE_S), le
 *   bucket reste privé.
 * - Un refus d'autorisation (mauvaise clé) répond 503 avec un message de
 *   configuration, distinct de « momentanément indisponible » (panne).
 */
export class PiloteSupabase implements PiloteStockage {
  readonly nom: NomPiloteStockage = 'supabase';
  private readonly logger = new Logger(PiloteSupabase.name);
  private readonly base: string;

  constructor(
    private readonly config: ConfigSupabaseStockage,
    private readonly fetchFn: typeof fetch = fetch,
  ) {
    this.base = `${config.url.replace(/\/+$/, '')}/storage/v1`;
  }

  private cheminObjet(cle: string): string {
    verifierCle(cle);
    const segments = cle.split('/').map(encodeURIComponent).join('/');
    return `${encodeURIComponent(this.config.bucket)}/${segments}`;
  }

  /**
   * Appel HTTP vers Supabase avec authentification et délai d'expiration.
   * Une erreur réseau ou un dépassement de délai devient une 503 ; le
   * message journalisé ne contient ni la clé ni le corps de la requête.
   */
  private async appeler(operation: string, chemin: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchFn(`${this.base}/${chemin}`, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          authorization: `Bearer ${this.config.serviceRoleKey}`,
          apikey: this.config.serviceRoleKey,
        },
        redirect: 'error',
        signal: AbortSignal.timeout(this.config.delaiExpirationMs),
      });
    } catch (erreur) {
      // `DOMException` (délai dépassé) ne dérive pas toujours d'`Error` :
      // on lit son nom sans présumer de sa classe.
      const nomBrut = (erreur as { name?: unknown } | null)?.name;
      const nom = typeof nomBrut === 'string' ? nomBrut : 'Erreur';
      const delaiDepasse = nom === 'TimeoutError' || nom === 'AbortError';
      this.logger.error(
        delaiDepasse
          ? `Supabase Storage (${operation}) : aucune réponse après ${this.config.delaiExpirationMs} ms`
          : `Supabase Storage (${operation}) : appel impossible (${nom})`,
      );
      throw new ServiceUnavailableException(MESSAGE_INDISPONIBLE);
    }
  }

  /**
   * Journalise un échec HTTP puis lève une 503.
   *
   * - Refus d'autorisation (HTTP 401/403, ou corps portant `statusCode`
   *   401/403 sous un autre statut 4xx, par exemple « row-level security »
   *   sous un HTTP 400) : erreur de configuration, journalisée avec la marche
   *   à suivre mais sans le corps ;
   * - autre échec (5xx…) : panne, journalisée avec un extrait du corps.
   *
   * La clé n'apparaît jamais : elle est masquée si le corps la reprend.
   */
  private async echec(operation: string, reponse: Response): Promise<never> {
    const corps = await reponse.text().catch(() => '');
    if (estRefusAutorisation(reponse.status, corps)) {
      this.logger.error(
        `Supabase Storage (${operation}) : HTTP ${reponse.status}, clé Supabase refusée : ${CONSEIL_CLE_SUPABASE}`,
      );
      throw new ServiceUnavailableException(MESSAGE_ACCES_REFUSE);
    }
    const extrait = this.masquerCle(corps.slice(0, EXTRAIT_MAX));
    this.logger.error(`Supabase Storage (${operation}) : HTTP ${reponse.status} ${extrait}`);
    throw new ServiceUnavailableException(MESSAGE_INDISPONIBLE);
  }

  private masquerCle(texte: string): string {
    const cle = this.config.serviceRoleKey;
    return cle === '' ? texte : texte.split(cle).join('[clé masquée]');
  }

  async ecrire(cle: string, contenu: Buffer, typeMime: string): Promise<void> {
    const reponse = await this.appeler('dépôt', `object/${this.cheminObjet(cle)}`, {
      method: 'POST',
      headers: {
        'content-type': typeMime,
        // Jamais d'écrasement : une clé déjà prise est une anomalie.
        'x-upsert': 'false',
        'cache-control': 'no-store',
      },
      // Vue sans copie : le type Buffer n'est pas accepté tel quel par BodyInit.
      body: new Uint8Array(contenu.buffer as ArrayBuffer, contenu.byteOffset, contenu.byteLength),
    });
    if (!reponse.ok) await this.echec('dépôt', reponse);
  }

  async supprimer(cle: string): Promise<void> {
    const reponse = await this.appeler('suppression', `object/${this.cheminObjet(cle)}`, {
      method: 'DELETE',
    });
    if (!reponse.ok && reponse.status !== 404) await this.echec('suppression', reponse);
  }

  async ouvrir(cle: string, options: OptionsOuverture): Promise<AccesContenu> {
    const reponse = await this.appeler('signature', `object/sign/${this.cheminObjet(cle)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ expiresIn: this.config.dureeUrlSigneeS }),
    });

    if (!reponse.ok) {
      if (await this.estIntrouvable(reponse)) throw new ContenuIntrouvableError(cle);
      await this.echec('signature', reponse);
    }

    const corps = (await reponse.json().catch(() => null)) as { signedURL?: unknown } | null;
    const signee = corps?.signedURL;
    // Chemin relatif attendu (« /object/sign/… ») : refuser toute autre forme
    // évite de rediriger le client vers un hôte inattendu.
    if (typeof signee !== 'string' || !signee.startsWith('/') || signee.startsWith('//')) {
      this.logger.error('Supabase Storage (signature) : réponse sans URL signée exploitable');
      throw new ServiceUnavailableException(MESSAGE_INDISPONIBLE);
    }

    const separateur = signee.includes('?') ? '&' : '?';
    const telechargement = `download=${encodeURIComponent(options.nomTelechargement)}`;
    return { mode: 'redirection', url: `${this.base}${signee}${separateur}${telechargement}` };
  }

  /**
   * Supabase signale un objet absent par un 404, ou par un 400 dont le corps
   * porte `statusCode: "404"` selon les versions du service.
   */
  private async estIntrouvable(reponse: Response): Promise<boolean> {
    if (reponse.status === 404) return true;
    if (reponse.status !== 400) return false;
    const corps = (await reponse.clone().json().catch(() => null)) as {
      statusCode?: unknown;
    } | null;
    return String(corps?.statusCode) === '404';
  }
}
