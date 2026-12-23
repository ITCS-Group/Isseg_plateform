import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigSupabaseStockage } from '../storage.config';
import {
  ContenuIntrouvableError,
  MESSAGE_ACCES_REFUSE,
  MESSAGE_INDISPONIBLE,
} from './pilote-stockage';
import { estRefusAutorisation, PiloteSupabase } from './pilote-supabase';

const CLE = '2026/12/0f8fad5b-d9cb-469f-a165-70867728950e.pdf';
const SECRET = 'cle-service-role-tres-secrete';

const CONFIG: ConfigSupabaseStockage = {
  url: 'https://projet.supabase.co',
  bucket: 'isseg-fichiers',
  serviceRoleKey: SECRET,
  delaiExpirationMs: 5_000,
  dureeUrlSigneeS: 60,
};

function reponse(status: number, corps: unknown = {}): Response {
  return new Response(typeof corps === 'string' ? corps : JSON.stringify(corps), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('PiloteSupabase', () => {
  let fetchMock: jest.Mock;
  let pilote: PiloteSupabase;
  let journalErreur: jest.SpyInstance;

  beforeEach(() => {
    fetchMock = jest.fn().mockResolvedValue(reponse(200, { Key: 'ok' }));
    pilote = new PiloteSupabase(CONFIG, fetchMock as unknown as typeof fetch);
    journalErreur = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    journalErreur.mockRestore();
  });

  function appel(index = 0): { url: string; init: RequestInit } {
    const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit];
    return { url, init };
  }

  function journal(): string {
    return journalErreur.mock.calls.map((args) => args.join(' ')).join('\n');
  }

  describe('ecrire', () => {
    it('envoie le contenu au bucket, sans écrasement, authentifié et borné dans le temps', async () => {
      const contenu = Buffer.from('%PDF-1.7');
      await pilote.ecrire(CLE, contenu, 'application/pdf');

      const { url, init } = appel();
      expect(url).toBe(`https://projet.supabase.co/storage/v1/object/isseg-fichiers/${CLE}`);
      expect(init.method).toBe('POST');
      expect(init.headers).toMatchObject({
        'content-type': 'application/pdf',
        'x-upsert': 'false',
        authorization: `Bearer ${SECRET}`,
        apikey: SECRET,
      });
      expect(Buffer.from(init.body as Uint8Array)).toEqual(contenu);
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(init.redirect).toBe('error');
    });

    it('arme un délai d’expiration avec la valeur configurée', async () => {
      const timeout = jest.spyOn(AbortSignal, 'timeout');
      await pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf');
      expect(timeout).toHaveBeenCalledWith(5_000);
      timeout.mockRestore();
    });

    it('transforme un dépassement de délai en 503 sans divulguer la clé', async () => {
      const erreur = new Error('The operation was aborted due to timeout');
      erreur.name = 'TimeoutError';
      fetchMock.mockRejectedValue(erreur);

      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(journal()).toContain('aucune réponse après 5000 ms');
      expect(journal()).not.toContain(SECRET);
    });

    it('interrompt réellement un appel qui ne répond pas', async () => {
      const lent = new PiloteSupabase(
        { ...CONFIG, delaiExpirationMs: 20 },
        ((_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
          })) as unknown as typeof fetch,
      );
      await expect(lent.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(journal()).toContain('aucune réponse après 20 ms');
    });

    it('transforme une erreur réseau en 503', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));
      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(journal()).toContain('appel impossible (TypeError)');
    });

    it('transforme une réponse d’erreur HTTP en 503 et journalise le statut', async () => {
      fetchMock.mockResolvedValue(reponse(400, { error: 'Duplicate' }));
      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toThrow(
        new ServiceUnavailableException(MESSAGE_INDISPONIBLE),
      );
      expect(journal()).toContain('HTTP 400');
      expect(journal()).not.toContain(SECRET);
    });

    it('masque la clé si le corps d’une erreur la reprend', async () => {
      fetchMock.mockResolvedValue(reponse(500, `erreur pour la clé ${SECRET}`));
      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toThrow(
        MESSAGE_INDISPONIBLE,
      );
      expect(journal()).toContain('HTTP 500');
      expect(journal()).toContain('[clé masquée]');
      expect(journal()).not.toContain(SECRET);
    });

    it.each([
      ['un HTTP 401', reponse(401, { message: 'Invalid JWT' })],
      ['un HTTP 403', reponse(403, { error: 'Unauthorized' })],
      [
        'un HTTP 400 portant statusCode 403 (row-level security)',
        reponse(400, {
          statusCode: '403',
          error: 'Unauthorized',
          message: 'new row violates row-level security policy',
        }),
      ],
      [
        'un HTTP 400 portant statusCode 401 numérique',
        reponse(400, { statusCode: 401, error: 'AccessDenied' }),
      ],
    ])('classe %s en erreur de configuration (503 distinct, sans corps ni clé)', async (_l, rep) => {
      fetchMock.mockResolvedValue(rep);
      await expect(pilote.ecrire(CLE, Buffer.from('%PDF-'), 'application/pdf')).rejects.toThrow(
        new ServiceUnavailableException(MESSAGE_ACCES_REFUSE),
      );
      expect(MESSAGE_ACCES_REFUSE).not.toBe(MESSAGE_INDISPONIBLE);
      expect(journal()).toContain(
        'clé Supabase refusée : utiliser la clé secrète (service_role ou sb_secret_…)',
      );
      expect(journal()).not.toContain('row-level security policy');
      expect(journal()).not.toContain(SECRET);
    });

    it('refuse une clé invalide sans appeler Supabase', async () => {
      await expect(pilote.ecrire('../autre-bucket/x.pdf', Buffer.from('x'), 'application/pdf')).rejects.toThrow(
        'Clé de stockage invalide',
      );
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('supprimer', () => {
    it('supprime l’objet, et tolère un objet déjà absent', async () => {
      await pilote.supprimer(CLE);
      expect(appel().url).toBe(`https://projet.supabase.co/storage/v1/object/isseg-fichiers/${CLE}`);
      expect(appel().init.method).toBe('DELETE');

      fetchMock.mockResolvedValue(reponse(404));
      await expect(pilote.supprimer(CLE)).resolves.toBeUndefined();
    });
  });

  describe('ouvrir', () => {
    it('demande une URL signée de courte durée et la rend avec le nom de téléchargement', async () => {
      fetchMock.mockResolvedValue(
        reponse(200, { signedURL: `/object/sign/isseg-fichiers/${CLE}?token=jeton` }),
      );

      const acces = await pilote.ouvrir(CLE, { nomTelechargement: 'relevé L1.pdf' });

      const { url, init } = appel();
      expect(url).toBe(`https://projet.supabase.co/storage/v1/object/sign/isseg-fichiers/${CLE}`);
      expect(JSON.parse(init.body as string)).toEqual({ expiresIn: 60 });
      expect(acces).toEqual({
        mode: 'redirection',
        url:
          `https://projet.supabase.co/storage/v1/object/sign/isseg-fichiers/${CLE}` +
          '?token=jeton&download=relev%C3%A9%20L1.pdf',
      });
      if (acces.mode === 'redirection') expect(acces.url).not.toContain(SECRET);
    });

    it.each([
      ['un 404', reponse(404, { message: 'not found' })],
      ['un 400 « statusCode 404 »', reponse(400, { statusCode: '404', error: 'not_found' })],
    ])('signale un objet absent (%s) par ContenuIntrouvableError', async (_libelle, rep) => {
      fetchMock.mockResolvedValue(rep);
      await expect(pilote.ouvrir(CLE, { nomTelechargement: 'x.pdf' })).rejects.toBeInstanceOf(
        ContenuIntrouvableError,
      );
    });

    it.each([
      ['sans URL', {}],
      ['avec une URL absolue', { signedURL: 'https://ailleurs.example/x' }],
      ['avec une URL relative au protocole', { signedURL: '//ailleurs.example/x' }],
    ])('refuse une réponse %s (pas de redirection ouverte)', async (_libelle, corps) => {
      fetchMock.mockResolvedValue(reponse(200, corps));
      await expect(pilote.ouvrir(CLE, { nomTelechargement: 'x.pdf' })).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('transforme une erreur serveur en 503', async () => {
      fetchMock.mockResolvedValue(reponse(500, 'erreur interne'));
      await expect(pilote.ouvrir(CLE, { nomTelechargement: 'x.pdf' })).rejects.toThrow(
        MESSAGE_INDISPONIBLE,
      );
    });

    it('classe un refus d’autorisation à la signature en erreur de configuration', async () => {
      fetchMock.mockResolvedValue(reponse(400, { statusCode: '403', error: 'Unauthorized' }));
      await expect(pilote.ouvrir(CLE, { nomTelechargement: 'x.pdf' })).rejects.toThrow(
        MESSAGE_ACCES_REFUSE,
      );
    });
  });

  describe('estRefusAutorisation', () => {
    it.each([
      [401, '', true],
      [403, '', true],
      [400, '{"statusCode":"403","error":"Unauthorized"}', true],
      [400, 'AccessDenied', true],
      [400, 'new row violates row-level security policy', true],
      [400, '{"statusCode":"404","error":"not_found"}', false],
      [400, '{"error":"Duplicate"}', false],
      [500, '{"statusCode":"403"}', false],
      [503, 'AccessDenied', false],
    ])('HTTP %p, corps %p → %p', (statut, corps, attendu) => {
      expect(estRefusAutorisation(statut, corps)).toBe(attendu);
    });
  });
});
