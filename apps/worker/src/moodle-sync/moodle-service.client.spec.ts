import {
  ResultatAppel,
  appelerMoodleService,
  classerErreurAppel,
  classerReponse,
  detailsResultat,
  messageEchec,
} from './moodle-service.client';

const SECRET = 'secret-de-service-de-test-0123456789';
const OPTIONS = {
  urlService: 'http://moodle-service:3003',
  secret: SECRET,
  delaiExpirationMs: 70_000,
};
const PAYLOAD = {
  idnumber: '0f1e2d3c-0000-4000-8000-000000000042',
  email: 'awa.bah@isseg.test',
  prenom: 'Awa',
  nom: 'BAH',
};

const json = (corps: unknown) => JSON.stringify(corps);

describe('classerReponse', () => {
  it.each<[string, number, string, ResultatAppel]>([
    [
      '200 avec operation',
      200,
      json({ moodleId: 42, operation: 'CREE' }),
      { issue: 'succes', statut: 200, operation: 'CREE' },
    ],
    [
      '200 sans operation',
      200,
      json({ moodleId: 42 }),
      { issue: 'succes', statut: 200, operation: 'inconnue' },
    ],
    [
      '200 avec une operation de forme inattendue',
      200,
      json({ operation: 'awa.bah@isseg.test' }),
      { issue: 'succes', statut: 200, operation: 'inconnue' },
    ],
    [
      '200 non JSON (portail captif)',
      200,
      '<html>Connexion requise</html>',
      { issue: 'reessayable', motif: 'reponse_illisible', statut: 200 },
    ],
    [
      '503 MOODLE_INDISPONIBLE',
      503,
      json({
        statusCode: 503,
        error: 'MOODLE_INDISPONIBLE',
        reessayable: true,
      }),
      { issue: 'reessayable', motif: 'moodle_indisponible', statut: 503 },
    ],
    [
      '503 sans corps (proxy)',
      503,
      '',
      { issue: 'reessayable', motif: 'moodle_indisponible', statut: 503 },
    ],
    [
      '500',
      500,
      json({ statusCode: 500 }),
      { issue: 'reessayable', motif: 'erreur_serveur', statut: 500 },
    ],
    [
      '502 (proxy)',
      502,
      'Bad Gateway',
      { issue: 'reessayable', motif: 'erreur_serveur', statut: 502 },
    ],
    ['429', 429, '', { issue: 'reessayable', motif: 'surcharge', statut: 429 }],
    ['408', 408, '', { issue: 'reessayable', motif: 'surcharge', statut: 408 }],
    [
      '422 DEPENDANCE_ABSENTE',
      422,
      json({
        statusCode: 422,
        error: 'DEPENDANCE_ABSENTE',
        dependance: 'CATEGORIE',
        idnumber: 'x',
        message: 'Catégorie absente',
        reessayable: false,
      }),
      {
        issue: 'reessayable',
        motif: 'dependance_absente',
        statut: 422,
        dependance: 'CATEGORIE',
      },
    ],
    [
      '422 DEPENDANCE_ABSENTE avec une dépendance inconnue',
      422,
      json({ error: 'DEPENDANCE_ABSENTE', dependance: 'awa.bah@isseg.test' }),
      { issue: 'reessayable', motif: 'dependance_absente', statut: 422 },
    ],
    [
      '422 MOODLE_REJET',
      422,
      json({
        statusCode: 422,
        error: 'MOODLE_REJET',
        code: 'shortnametaken',
        message: 'Short name is already used',
        reessayable: false,
      }),
      {
        issue: 'definitive',
        motif: 'rejet_moodle',
        statut: 422,
        code: 'shortnametaken',
      },
    ],
    [
      '422 MOODLE_REJET avec un code de forme inattendue',
      422,
      json({ error: 'MOODLE_REJET', code: 'awa bah <awa.bah@isseg.test>' }),
      { issue: 'definitive', motif: 'rejet_moodle', statut: 422 },
    ],
    [
      '422 sans erreur reconnue',
      422,
      'texte',
      { issue: 'definitive', motif: 'rejet_inattendu', statut: 422 },
    ],
    [
      '400 (contrat)',
      400,
      json({ statusCode: 400, message: ['email must be an email'] }),
      { issue: 'definitive', motif: 'contrat_non_respecte', statut: 400 },
    ],
    [
      '401 (secret)',
      401,
      json({ statusCode: 401, message: 'Unauthorized' }),
      { issue: 'definitive', motif: 'secret_refuse', statut: 401 },
    ],
    [
      '404 (mauvaise URL)',
      404,
      '',
      { issue: 'definitive', motif: 'http_inattendu', statut: 404 },
    ],
    [
      '302 (redirection)',
      302,
      '',
      { issue: 'definitive', motif: 'redirection', statut: 302 },
    ],
  ])('%s', (_cas, statut, corps, attendu) => {
    expect(classerReponse(statut, corps)).toEqual(attendu);
  });
});

describe('classerErreurAppel', () => {
  it('reconnaît un délai dépassé (AbortSignal.timeout)', () => {
    expect(
      classerErreurAppel(new DOMException('expiré', 'TimeoutError')),
    ).toEqual({ issue: 'reessayable', motif: 'delai_depasse' });
  });

  it("retient le code d'une erreur réseau, jamais son message", () => {
    const erreur = Object.assign(new TypeError(`fetch failed ${SECRET}`), {
      cause: { code: 'ECONNREFUSED' },
    });
    const resultat = classerErreurAppel(erreur);
    expect(resultat).toEqual({
      issue: 'reessayable',
      motif: 'erreur_reseau',
      code: 'ECONNREFUSED',
    });
    expect(JSON.stringify(resultat)).not.toContain(SECRET);
  });

  it('classe une erreur inconnue en erreur réseau, sans code', () => {
    expect(classerErreurAppel('bizarre')).toEqual({
      issue: 'reessayable',
      motif: 'erreur_reseau',
    });
    expect(
      classerErreurAppel(
        Object.assign(new Error('x'), { code: 'awa.bah@isseg.test' }),
      ),
    ).toEqual({ issue: 'reessayable', motif: 'erreur_reseau' });
  });
});

describe('appelerMoodleService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('envoie le payload tel quel en POST JSON, avec le secret en en-tête', async () => {
    const fetchSimule = jest.fn(
      async (..._args: Parameters<typeof fetch>) =>
        new Response(json({ moodleId: 42, operation: 'CREE' }), {
          status: 200,
        }),
    );
    const resultat = await appelerMoodleService('/sync/utilisateurs', PAYLOAD, {
      ...OPTIONS,
      fetch: fetchSimule as unknown as typeof fetch,
    });

    expect(resultat).toEqual({
      issue: 'succes',
      statut: 200,
      operation: 'CREE',
    });
    expect(fetchSimule).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSimule.mock.calls[0];
    expect(url).toBe('http://moodle-service:3003/sync/utilisateurs');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Service-Token': SECRET,
    });
    expect(JSON.parse(init?.body as string)).toEqual(PAYLOAD);
    expect(init?.redirect).toBe('manual');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("transmet le délai d'expiration configuré à AbortSignal.timeout", async () => {
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    await appelerMoodleService('/sync/cours', PAYLOAD, {
      ...OPTIONS,
      delaiExpirationMs: 12_345,
      fetch: (async () =>
        new Response(json({ operation: 'EXISTANT' }), {
          status: 200,
        })) as unknown as typeof fetch,
    });
    expect(timeout).toHaveBeenCalledWith(12_345);
  });

  it("interrompt l'appel au délai dépassé et le classe réessayable", async () => {
    // Faux microservice qui ne répond jamais : seul le signal l'interrompt.
    const fetchMuet = ((_url: string, init: RequestInit) =>
      new Promise((_resoudre, rejeter) => {
        init.signal?.addEventListener('abort', () =>
          rejeter(init.signal?.reason),
        );
      })) as unknown as typeof fetch;
    const resultat = await appelerMoodleService('/sync/cours', PAYLOAD, {
      ...OPTIONS,
      delaiExpirationMs: 20,
      fetch: fetchMuet,
    });
    expect(resultat).toEqual({ issue: 'reessayable', motif: 'delai_depasse' });
  });

  it('classe une erreur réseau sans lever', async () => {
    const resultat = await appelerMoodleService('/sync/cours', PAYLOAD, {
      ...OPTIONS,
      fetch: (async () => {
        throw Object.assign(new TypeError('fetch failed'), {
          cause: { code: 'ENOTFOUND' },
        });
      }) as unknown as typeof fetch,
    });
    expect(resultat).toEqual({
      issue: 'reessayable',
      motif: 'erreur_reseau',
      code: 'ENOTFOUND',
    });
  });
});

describe('detailsResultat et messageEchec', () => {
  it('décrivent un résultat par des champs sûrs uniquement', () => {
    expect(
      detailsResultat({ issue: 'succes', statut: 200, operation: 'CREE' }),
    ).toBe('statut=200 operation=CREE');
    expect(
      detailsResultat({
        issue: 'reessayable',
        motif: 'dependance_absente',
        statut: 422,
        dependance: 'COURS',
      }),
    ).toBe('statut=422 motif=dependance_absente dependance=COURS');
    expect(
      detailsResultat({
        issue: 'reessayable',
        motif: 'erreur_reseau',
        code: 'ECONNRESET',
      }),
    ).toBe('statut=aucun motif=erreur_reseau code=ECONNRESET');
  });

  it('mentionne MOODLE_SERVICE_SECRET pour un 401, sans sa valeur', () => {
    const message = messageEchec(
      { issue: 'definitive', motif: 'secret_refuse', statut: 401 },
      '/sync/cours',
      70_000,
    );
    expect(message).toContain('MOODLE_SERVICE_SECRET');
    expect(message).not.toContain(SECRET);
  });

  it('cite le délai et le code Moodle', () => {
    expect(
      messageEchec(
        { issue: 'reessayable', motif: 'delai_depasse' },
        '/sync/cours',
        70_000,
      ),
    ).toContain('70000 ms');
    expect(
      messageEchec(
        {
          issue: 'definitive',
          motif: 'rejet_moodle',
          statut: 422,
          code: 'invalidparameter',
        },
        '/sync/cours',
        70_000,
      ),
    ).toContain('code=invalidparameter');
  });
});
