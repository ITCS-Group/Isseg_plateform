import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigS3Stockage, NomPiloteStockage } from '../storage.config';
import {
  type AccesContenu,
  ContenuIntrouvableError,
  MESSAGE_ACCES_REFUSE,
  MESSAGE_INDISPONIBLE,
  type OptionsOuverture,
  type PiloteStockage,
  verifierCle,
} from './pilote-stockage';

/**
 * Codes d'erreur S3 qui signalent une erreur de configuration (clé fausse ou
 * sans droit, bucket inexistant), pas une panne passagère. `Forbidden` est le
 * nom donné par le SDK à un 403 sans corps (HeadObject).
 */
const CODES_REFUS = new Set([
  'AccessDenied',
  'AllAccessDisabled',
  'Forbidden',
  'InvalidAccessKeyId',
  'InvalidToken',
  'NoSuchBucket',
  'SignatureDoesNotMatch',
]);

const CODES_INTROUVABLE = new Set(['NoSuchKey', 'NotFound']);

/** Le fournisseur refuse l'en-tête `If-None-Match` (écriture conditionnelle). */
const CODES_NON_PRIS_EN_CHARGE = new Set(['NotImplemented']);

/** Délai dépassé : `AbortSignal.timeout` ou délais du gestionnaire HTTP. */
const CODES_DELAI = new Set(['TimeoutError', 'AbortError', 'RequestTimeout']);

type ClasseErreurS3 = 'refus' | 'introuvable' | 'existe' | 'non-pris-en-charge' | 'delai' | 'panne';

interface ErreurS3 {
  nom: string;
  statut: number | undefined;
  classe: ClasseErreurS3;
}

/**
 * Classe une erreur du SDK S3 d'après son nom (code d'erreur S3) et son
 * statut HTTP. Ne lit jamais le message : il peut citer l'identifiant de clé
 * (`SignatureDoesNotMatch` renvoie notamment `AWSAccessKeyId`).
 */
export function classerErreurS3(erreur: unknown): ErreurS3 {
  const brut = erreur as { name?: unknown; $metadata?: { httpStatusCode?: unknown } } | null;
  const nom = typeof brut?.name === 'string' ? brut.name : 'Erreur';
  const statutBrut = brut?.$metadata?.httpStatusCode;
  const statut = typeof statutBrut === 'number' ? statutBrut : undefined;

  let classe: ClasseErreurS3 = 'panne';
  if (CODES_REFUS.has(nom) || statut === 401 || statut === 403) classe = 'refus';
  else if (CODES_INTROUVABLE.has(nom) || statut === 404) classe = 'introuvable';
  else if (nom === 'PreconditionFailed' || statut === 412) classe = 'existe';
  else if (CODES_NON_PRIS_EN_CHARGE.has(nom) || statut === 501) classe = 'non-pris-en-charge';
  else if (CODES_DELAI.has(nom)) classe = 'delai';
  return { nom, statut, classe };
}

/**
 * Client S3 du pilote : délais explicites sur la connexion et la requête,
 * **aucun réessai** (`maxAttempts: 1` ; contraintes réseau, `.claude/CLAUDE.md` :
 * le client redépose, un réessai serveur retiendrait le fichier en mémoire).
 * Les sommes de contrôle ne sont calculées que si l'opération l'exige :
 * plusieurs fournisseurs compatibles refusent les en-têtes ajoutés par
 * défaut depuis 2025.
 */
export function creerClientS3(config: ConfigS3Stockage): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint ?? undefined,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    maxAttempts: 1,
    requestHandler: {
      connectionTimeout: config.delaiExpirationMs,
      requestTimeout: config.delaiExpirationMs,
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

/**
 * En-tête `Content-Disposition: attachment` (RFC 6266) : nom ASCII de repli
 * et nom UTF-8 encodé.
 */
export function dispositionTelechargement(nom: string): string {
  const ascii = nom.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`;
}

/**
 * Pilote générique compatible S3 : Amazon S3, MinIO (auto-hébergé),
 * Cloudflare R2, Scaleway, OVH, Wasabi, Supabase (point d'accès S3)…
 *
 * - Écriture sans écrasement : `If-None-Match: *` (le fournisseur refuse si
 *   la clé existe). Si le fournisseur répond « non pris en charge » (501),
 *   ou si S3_ECRITURE_CONDITIONNELLE=false, contrôle préalable par
 *   HeadObject (une petite fenêtre de concurrence subsiste, sans portée
 *   pratique : les clés sont des UUID générés par le serveur).
 * - Lecture : HeadObject (contenu présent ?) puis redirection vers une URL
 *   GetObject présignée de courte durée, en téléchargement (`attachment`).
 *   L'URL porte l'identifiant de clé d'accès (paramètre X-Amz-Credential,
 *   comme toute URL présignée S3), jamais la clé secrète.
 * - Suppression idempotente (objet absent : sans effet).
 * - Chaque appel porte un délai d'expiration, sans réessai.
 * - Refus d'accès (AccessDenied, InvalidAccessKeyId, SignatureDoesNotMatch…)
 *   classés en erreur de configuration (503, message distinct de la panne).
 * - Les identifiants ne sont jamais journalisés : seuls le code d'erreur S3
 *   et le statut HTTP le sont.
 */
export class PiloteS3 implements PiloteStockage {
  readonly nom: NomPiloteStockage = 's3';
  private readonly logger = new Logger(PiloteS3.name);
  private ecritureConditionnelle: boolean;

  constructor(
    private readonly config: ConfigS3Stockage,
    private readonly client: S3Client = creerClientS3(config),
  ) {
    this.ecritureConditionnelle = config.ecritureConditionnelle;
  }

  /** Options de chaque appel : délai d'expiration global de l'opération. */
  private options(): { abortSignal: AbortSignal } {
    return { abortSignal: AbortSignal.timeout(this.config.delaiExpirationMs) };
  }

  /** Journalise puis convertit une erreur S3 en 503 (refus ou panne). */
  private echec(operation: string, erreur: ErreurS3): ServiceUnavailableException {
    const statut = erreur.statut === undefined ? '' : `, HTTP ${erreur.statut}`;
    if (erreur.classe === 'refus') {
      this.logger.error(
        `S3 (${operation}) : accès refusé (${erreur.nom}${statut}) : vérifier S3_ACCESS_KEY_ID, ` +
          'S3_SECRET_ACCESS_KEY, les droits de la clé sur le bucket et S3_BUCKET',
      );
      return new ServiceUnavailableException(MESSAGE_ACCES_REFUSE);
    }
    this.logger.error(
      erreur.classe === 'delai'
        ? `S3 (${operation}) : aucune réponse après ${this.config.delaiExpirationMs} ms`
        : `S3 (${operation}) : échec (${erreur.nom}${statut})`,
    );
    return new ServiceUnavailableException(MESSAGE_INDISPONIBLE);
  }

  private cle(cle: string): string {
    verifierCle(cle);
    return cle;
  }

  async ecrire(cle: string, contenu: Buffer, typeMime: string): Promise<void> {
    const Key = this.cle(cle);
    const objet = {
      Bucket: this.config.bucket,
      Key,
      Body: contenu,
      ContentType: typeMime,
      ContentLength: contenu.length,
      CacheControl: 'no-store',
    };

    if (this.ecritureConditionnelle) {
      try {
        await this.client.send(new PutObjectCommand({ ...objet, IfNoneMatch: '*' }), this.options());
        return;
      } catch (brute) {
        const erreur = classerErreurS3(brute);
        if (erreur.classe === 'existe') throw this.cleDejaPrise(cle);
        if (erreur.classe !== 'non-pris-en-charge') throw this.echec('dépôt', erreur);
        this.ecritureConditionnelle = false;
        this.logger.warn(
          'S3 : écriture conditionnelle (If-None-Match) non prise en charge par le fournisseur, ' +
            'contrôle préalable par HeadObject (S3_ECRITURE_CONDITIONNELLE=false pour l’imposer)',
        );
      }
    }

    if (await this.existe(Key, 'dépôt')) throw this.cleDejaPrise(cle);
    try {
      await this.client.send(new PutObjectCommand(objet), this.options());
    } catch (brute) {
      throw this.echec('dépôt', classerErreurS3(brute));
    }
  }

  /** Une clé UUID déjà prise est une anomalie : jamais d'écrasement. */
  private cleDejaPrise(cle: string): Error {
    this.logger.error(`S3 (dépôt) : un objet existe déjà sous la clé ${cle}, écrasement refusé`);
    return new Error('Clé de stockage déjà utilisée : écrasement refusé');
  }

  /** HeadObject : `true` si l'objet existe, `false` s'il est absent. */
  private async existe(Key: string, operation: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({ Bucket: this.config.bucket, Key }),
        this.options(),
      );
      return true;
    } catch (brute) {
      const erreur = classerErreurS3(brute);
      if (erreur.classe === 'introuvable') return false;
      throw this.echec(operation, erreur);
    }
  }

  async supprimer(cle: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.config.bucket, Key: this.cle(cle) }),
        this.options(),
      );
    } catch (brute) {
      const erreur = classerErreurS3(brute);
      if (erreur.classe !== 'introuvable') throw this.echec('suppression', erreur);
    }
  }

  async ouvrir(cle: string, options: OptionsOuverture): Promise<AccesContenu> {
    const Key = this.cle(cle);
    if (!(await this.existe(Key, 'lecture'))) throw new ContenuIntrouvableError(cle);

    try {
      // Calcul local (aucun appel réseau) : signature SigV4 de l'URL.
      const url = await getSignedUrl(
        this.client,
        new GetObjectCommand({
          Bucket: this.config.bucket,
          Key,
          ResponseContentDisposition: dispositionTelechargement(options.nomTelechargement),
          ResponseCacheControl: 'private, no-store',
        }),
        { expiresIn: this.config.dureeUrlSigneeS },
      );
      return { mode: 'redirection', url };
    } catch (brute) {
      throw this.echec('signature', classerErreurS3(brute));
    }
  }
}
