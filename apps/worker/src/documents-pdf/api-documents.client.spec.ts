import {
  type OptionsApiDocuments,
  classerErreurAppel,
  classerReponse,
  deposerPdf,
  lireContenu,
  lireContenuDocument,
  messageEchec,
  signalerEchec,
} from './api-documents.client';

const SECRET = 'secret-de-service-de-test-0123456789';
const ID = '6f1c1d2e-3b4a-4c5d-8e9f-0a1b2c3d4e5f';

const CONTENU = {
  id: ID,
  numero: 'DEMO-2026-00001',
  modele: 'DEMONSTRATION_V1',
  statut: 'DEMANDE',
  jetonVerification: 'A'.repeat(32),
  demandeLe: '2026-12-23T10:00:00.000Z',
  donnees: { titre: 'T', texte: 'X' },
};

function reponse(statut: number, corps: unknown): Response {
  return new Response(typeof corps === 'string' ? corps : JSON.stringify(corps), { status: statut });
}

function options(fetchSimule: jest.Mock): OptionsApiDocuments {
  return { urlApi: 'http://api:3001/api/v1', secret: SECRET, delaiExpirationMs: 5_000, fetch: fetchSimule };
}

describe('classerReponse', () => {
  const identite = (objet: Record<string, unknown>) => objet;

  it.each([
    [200, 'succes'],
    [409, 'conflit'],
    [404, 'definitive'],
    [401, 'definitive'],
    [400, 'definitive'],
    [413, 'definitive'],
    [415, 'definitive'],
    [302, 'definitive'],
    [408, 'reessayable'],
    [429, 'reessayable'],
    [500, 'reessayable'],
    [502, 'reessayable'],
    [503, 'reessayable'],
  ])('HTTP %i → %s', (statut, issue) => {
    expect(classerReponse(statut, '{}', identite).issue).toBe(issue);
  });

  it('2xx au corps non JSON : réessayable (proxy ou portail captif)', () => {
    expect(classerReponse(200, '<html>', identite)).toMatchObject({
      issue: 'reessayable',
      motif: 'reponse_illisible',
    });
  });

  it('2xx au corps non conforme : définitif', () => {
    expect(classerReponse(200, '{}', () => undefined)).toMatchObject({
      issue: 'definitive',
      motif: 'reponse_non_conforme',
    });
  });
});

describe('classerErreurAppel', () => {
  it('délai dépassé et erreur réseau : réessayables, code réseau conservé s’il est sûr', () => {
    const delai = new Error('x');
    delai.name = 'TimeoutError';
    expect(classerErreurAppel(delai)).toEqual({ issue: 'reessayable', motif: 'delai_depasse' });
    const reseau = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    expect(classerErreurAppel(reseau)).toEqual({ issue: 'reessayable', motif: 'erreur_reseau', code: 'ECONNREFUSED' });
    expect(classerErreurAppel({ code: 'pas un code !' })).toEqual({ issue: 'reessayable', motif: 'erreur_reseau' });
  });
});

describe('lireContenuDocument', () => {
  it('convertit la date et accepte des données nulles', () => {
    expect(lireContenuDocument({ ...CONTENU, donnees: null })).toMatchObject({
      demandeLe: new Date('2026-12-23T10:00:00.000Z'),
      donnees: null,
    });
  });

  it.each([
    ['statut inconnu', { statut: 'AUTRE' }],
    ['date illisible', { demandeLe: 'hier' }],
    ['données tableau', { donnees: [] }],
    ['numéro absent', { numero: undefined }],
  ])('refuse : %s', (_cas, surcharge) => {
    expect(lireContenuDocument({ ...CONTENU, ...surcharge })).toBeUndefined();
  });
});

describe('appels de l’API', () => {
  it('lireContenu : GET avec le secret, sans suivre les redirections, borné dans le temps', async () => {
    const fetchSimule = jest.fn().mockResolvedValue(reponse(200, CONTENU));
    const resultat = await lireContenu(ID, options(fetchSimule));

    expect(resultat).toMatchObject({ issue: 'succes', valeur: { numero: 'DEMO-2026-00001' } });
    const [url, init] = fetchSimule.mock.calls[0];
    expect(url).toBe(`http://api:3001/api/v1/interne/documents/${ID}/contenu`);
    expect(init).toMatchObject({ method: 'GET', redirect: 'manual' });
    expect(init.headers['X-Service-Token']).toBe(SECRET);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('deposerPdf : multipart avec le fichier PDF et son empreinte', async () => {
    const fetchSimule = jest.fn().mockResolvedValue(reponse(200, { statut: 'GENERE' }));
    const pdf = Buffer.from('%PDF-1.3 contenu');

    const resultat = await deposerPdf(ID, pdf, 'a'.repeat(64), 'DEMO-2026-00001.pdf', options(fetchSimule));

    expect(resultat).toEqual({ issue: 'succes', statut: 200, valeur: 'GENERE' });
    const [url, init] = fetchSimule.mock.calls[0];
    expect(url).toBe(`http://api:3001/api/v1/interne/documents/${ID}/fichier`);
    const formulaire = init.body as FormData;
    expect(formulaire.get('sha256')).toBe('a'.repeat(64));
    const fichier = formulaire.get('fichier') as File;
    expect(fichier.name).toBe('DEMO-2026-00001.pdf');
    expect(fichier.type).toBe('application/pdf');
    expect(Buffer.from(await fichier.arrayBuffer())).toEqual(pdf);
  });

  it('signalerEchec : motif tronqué à 500 caractères, JSON', async () => {
    const fetchSimule = jest.fn().mockResolvedValue(reponse(200, { statut: 'ECHEC' }));
    await signalerEchec(ID, 'x'.repeat(600), options(fetchSimule));
    const init = fetchSimule.mock.calls[0][1];
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body).motif).toHaveLength(500);
  });

  it('ne lève jamais : une exception de fetch devient un résultat classé', async () => {
    const fetchSimule = jest.fn().mockRejectedValue(new TypeError('fetch failed'));
    await expect(lireContenu(ID, options(fetchSimule))).resolves.toMatchObject({ issue: 'reessayable' });
  });
});

describe('messageEchec', () => {
  it('ne contient jamais le secret', () => {
    const message = messageEchec({ issue: 'definitive', motif: 'secret_refuse', statut: 401 }, 'contenu', 5_000);
    expect(message).toContain('DOCUMENTS_SERVICE_SECRET');
    expect(message).not.toContain(SECRET);
  });
});
