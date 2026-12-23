import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigS3Stockage } from '../storage.config';
import { classerErreurS3, creerClientS3, dispositionTelechargement, PiloteS3 } from './pilote-s3';
import { ContenuIntrouvableError, MESSAGE_ACCES_REFUSE, MESSAGE_INDISPONIBLE } from './pilote-stockage';

const CLE = '2026/12/0f8fad5b-d9cb-469f-a165-70867728950e.pdf';
const ID_CLE = 'AKIAIDENTIFIANTTEST';
const SECRET = 'secret-s3-tres-confidentiel';

const CONFIG: ConfigS3Stockage = {
  bucket: 'isseg-fichiers',
  region: 'us-east-1',
  endpoint: 'https://minio.isseg.example:9000',
  forcePathStyle: true,
  ecritureConditionnelle: true,
  accessKeyId: ID_CLE,
  secretAccessKey: SECRET,
  delaiExpirationMs: 5_000,
  dureeUrlSigneeS: 60,
};

/** Erreur telle que la lève le SDK (code S3 dans `name`, statut dans `$metadata`). */
function erreurS3(name: string, httpStatusCode: number, message = 'refus'): S3ServiceException {
  return new S3ServiceException({
    name,
    $fault: httpStatusCode >= 500 ? 'server' : 'client',
    $metadata: { httpStatusCode },
    // Le message d'un SignatureDoesNotMatch peut citer l'identifiant de clé.
    message: `${message} AWSAccessKeyId=${ID_CLE}`,
  });
}

describe('PiloteS3', () => {
  let send: jest.SpyInstance;
  let pilote: PiloteS3;
  let journalErreur: jest.SpyInstance;
  let journalAvertissement: jest.SpyInstance;

  function creer(config: ConfigS3Stockage = CONFIG): PiloteS3 {
    // Vrai client (la présignature est un calcul local), aucun appel réseau :
    // `send` est simulé.
    const client = creerClientS3(config);
    send = jest.spyOn(client, 'send').mockResolvedValue({} as never);
    return new PiloteS3(config, client);
  }

  beforeEach(() => {
    pilote = creer();
    journalErreur = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    journalAvertissement = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    journalErreur.mockRestore();
    journalAvertissement.mockRestore();
  });

  function journal(): string {
    return [...journalErreur.mock.calls, ...journalAvertissement.mock.calls]
      .map((args) => args.join(' '))
      .join('\n');
  }

  function commande(index = 0): { nom: string; input: Record<string, unknown> } {
    const cmd = send.mock.calls[index][0] as { constructor: { name: string }; input: Record<string, unknown> };
    return { nom: cmd.constructor.name, input: cmd.input };
  }

  describe('client', () => {
    it('n’effectue aucun réessai et borne connexion et requête dans le temps', async () => {
      const client = creerClientS3(CONFIG);
      expect(await client.config.maxAttempts()).toBe(1);
      expect(client.config.forcePathStyle).toBe(true);
    });
  });

  describe('ecrire', () => {
    it('écrit sans écrasement (If-None-Match: *), avec un délai d’expiration', async () => {
      const timeout = jest.spyOn(AbortSignal, 'timeout');
      const contenu = Buffer.from('%PDF-1.7');

      await pilote.ecrire(CLE, contenu, 'application/pdf');

      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand);
      expect(commande().input).toMatchObject({
        Bucket: 'isseg-fichiers',
        Key: CLE,
        Body: contenu,
        ContentType: 'application/pdf',
        ContentLength: contenu.length,
        IfNoneMatch: '*',
      });
      expect(send.mock.calls[0][1].abortSignal).toBeInstanceOf(AbortSignal);
      expect(timeout).toHaveBeenCalledWith(5_000);
      timeout.mockRestore();
    });

    it('refuse d’écraser un objet existant (412 PreconditionFailed)', async () => {
      send.mockRejectedValue(erreurS3('PreconditionFailed', 412));
      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toThrow(
        'écrasement refusé',
      );
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('se replie sur HeadObject si le fournisseur ne prend pas en charge If-None-Match', async () => {
      send
        .mockRejectedValueOnce(erreurS3('NotImplemented', 501))
        .mockRejectedValueOnce(erreurS3('NotFound', 404))
        .mockResolvedValueOnce({});

      await pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf');

      expect(send.mock.calls.map((appel) => (appel[0] as object).constructor)).toEqual([
        PutObjectCommand,
        HeadObjectCommand,
        PutObjectCommand,
      ]);
      expect(commande(2).input.IfNoneMatch).toBeUndefined();
      expect(journal()).toContain('If-None-Match) non prise en charge');

      // Mémorisé : le dépôt suivant passe directement par HeadObject.
      send.mockClear();
      send.mockRejectedValueOnce(erreurS3('NotFound', 404)).mockResolvedValueOnce({});
      await pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf');
      expect(send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
    });

    it('avec S3_ECRITURE_CONDITIONNELLE=false, refuse d’écraser après HeadObject', async () => {
      pilote = creer({ ...CONFIG, ecritureConditionnelle: false });
      send.mockResolvedValue({});

      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toThrow(
        'écrasement refusé',
      );
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
    });

    it.each([
      ['AccessDenied', 403],
      ['InvalidAccessKeyId', 403],
      ['SignatureDoesNotMatch', 403],
      ['NoSuchBucket', 404],
      ['Forbidden', 403],
    ])('classe %s en erreur de configuration (503 distinct), sans identifiant', async (nom, statut) => {
      send.mockRejectedValue(erreurS3(nom, statut));
      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toThrow(
        new ServiceUnavailableException(MESSAGE_ACCES_REFUSE),
      );
      expect(journal()).toContain(`accès refusé (${nom}, HTTP ${statut})`);
      expect(journal()).not.toContain(ID_CLE);
      expect(journal()).not.toContain(SECRET);
    });

    it('transforme une panne serveur (5xx) en 503 « momentanément indisponible »', async () => {
      send.mockRejectedValue(erreurS3('InternalError', 500));
      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toThrow(
        new ServiceUnavailableException(MESSAGE_INDISPONIBLE),
      );
      expect(journal()).toContain('échec (InternalError, HTTP 500)');
      expect(journal()).not.toContain(ID_CLE);
    });

    it('interrompt réellement un appel qui ne répond pas', async () => {
      pilote = creer({ ...CONFIG, delaiExpirationMs: 20 });
      send.mockImplementation(
        (_commande: unknown, options: { abortSignal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            options.abortSignal.addEventListener('abort', () => reject(options.abortSignal.reason));
          }),
      );
      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toThrow(
        MESSAGE_INDISPONIBLE,
      );
      expect(journal()).toContain('aucune réponse après 20 ms');
    });

    it('refuse une clé invalide sans appeler le fournisseur', async () => {
      await expect(pilote.ecrire('../autre/x.pdf', Buffer.from('x'), 'application/pdf')).rejects.toThrow(
        'Clé de stockage invalide',
      );
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe('supprimer', () => {
    it('supprime l’objet, et tolère un objet déjà absent', async () => {
      await pilote.supprimer(CLE);
      expect(send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
      expect(commande().input).toEqual({ Bucket: 'isseg-fichiers', Key: CLE });

      send.mockRejectedValue(erreurS3('NoSuchKey', 404));
      await expect(pilote.supprimer(CLE)).resolves.toBeUndefined();
    });

    it('signale un refus d’accès', async () => {
      send.mockRejectedValue(erreurS3('AccessDenied', 403));
      await expect(pilote.supprimer(CLE)).rejects.toThrow(MESSAGE_ACCES_REFUSE);
    });
  });

  describe('ouvrir', () => {
    it('vérifie la présence puis rend une URL GetObject présignée de courte durée', async () => {
      const acces = await pilote.ouvrir(CLE, { nomTelechargement: 'relevé L1.pdf' });

      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
      expect(acces.mode).toBe('redirection');
      if (acces.mode !== 'redirection') return;

      const url = new URL(acces.url);
      expect(`${url.origin}${url.pathname}`).toBe(
        `https://minio.isseg.example:9000/isseg-fichiers/${CLE}`,
      );
      expect(url.searchParams.get('X-Amz-Expires')).toBe('60');
      expect(url.searchParams.get('response-content-disposition')).toBe(
        dispositionTelechargement('relevé L1.pdf'),
      );
      expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
      expect(acces.url).not.toContain(SECRET);
    });

    it('signale un objet absent par ContenuIntrouvableError', async () => {
      send.mockRejectedValue(erreurS3('NotFound', 404));
      await expect(pilote.ouvrir(CLE, { nomTelechargement: 'x.pdf' })).rejects.toBeInstanceOf(
        ContenuIntrouvableError,
      );
    });

    it('classe un refus d’accès à la lecture en erreur de configuration', async () => {
      send.mockRejectedValue(erreurS3('Forbidden', 403));
      await expect(pilote.ouvrir(CLE, { nomTelechargement: 'x.pdf' })).rejects.toThrow(
        MESSAGE_ACCES_REFUSE,
      );
    });
  });
});

describe('classerErreurS3', () => {
  it.each([
    [{ name: 'AccessDenied', $metadata: { httpStatusCode: 403 } }, 'refus'],
    [{ name: 'Inconnu', $metadata: { httpStatusCode: 401 } }, 'refus'],
    [{ name: 'NoSuchBucket', $metadata: { httpStatusCode: 404 } }, 'refus'],
    [{ name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } }, 'introuvable'],
    [{ name: 'PreconditionFailed', $metadata: { httpStatusCode: 412 } }, 'existe'],
    [{ name: 'NotImplemented', $metadata: { httpStatusCode: 501 } }, 'non-pris-en-charge'],
    [{ name: 'TimeoutError' }, 'delai'],
    [{ name: 'InternalError', $metadata: { httpStatusCode: 500 } }, 'panne'],
    [new TypeError('fetch failed'), 'panne'],
    [null, 'panne'],
  ])('%p → %s', (erreur, classe) => {
    expect(classerErreurS3(erreur).classe).toBe(classe);
  });
});

describe('dispositionTelechargement', () => {
  it('donne un nom ASCII de repli et le nom UTF-8 encodé', () => {
    expect(dispositionTelechargement('relevé "L1".pdf')).toBe(
      `attachment; filename="relev_ _L1_.pdf"; filename*=UTF-8''relev%C3%A9%20%22L1%22.pdf`,
    );
  });
});
