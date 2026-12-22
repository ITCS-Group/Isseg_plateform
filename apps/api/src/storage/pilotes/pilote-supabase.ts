import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigSupabaseStockage, NomPiloteStockage } from '../storage.config';
import {
  type AccesContenu,
  ContenuIntrouvableError,
  type OptionsOuverture,
  type PiloteStockage,
  verifierCle,
} from './pilote-stockage';

/** Longueur maximale d'un extrait de réponse d'erreur conservé dans les journaux. */
const EXTRAIT_MAX = 200;

const MESSAGE_INDISPONIBLE = 'Stockage de fichiers momentanément indisponible, réessayez plus tard';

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

  /** Journalise un échec HTTP (statut et extrait du corps) puis lève une 503. */
  private async echec(operation: string, reponse: Response): Promise<never> {
    const extrait = (await reponse.text().catch(() => '')).slice(0, EXTRAIT_MAX);
    this.logger.error(`Supabase Storage (${operation}) : HTTP ${reponse.status} ${extrait}`);
    throw new ServiceUnavailableException(MESSAGE_INDISPONIBLE);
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
