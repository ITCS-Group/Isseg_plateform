import { Backoffs, Job, UnrecoverableError, Worker } from 'bullmq';
import {
  DELAI_BACKOFF_MOODLE_SYNC_MS,
  MOODLE_SYNC_QUEUE_NAME,
  ROUTES_MOODLE_SYNC,
  TENTATIVES_MOODLE_SYNC,
} from './moodle-sync.constants';
import {
  JournalMoodleSync,
  createMoodleSyncWorker,
  creerProcesseurMoodleSync,
} from './moodle-sync.worker';

// Aucun Redis : le Worker BullMQ est remplacé par un simulacre, le reste de
// BullMQ (UnrecoverableError, Backoffs) est conservé.
jest.mock('bullmq', () => {
  const reel = jest.requireActual('bullmq');
  return {
    ...reel,
    Worker: jest.fn().mockImplementation(() => ({
      on: jest.fn(),
      close: jest.fn().mockResolvedValue(undefined),
    })),
  };
});

const EVENT_ID = '8b6f2a1e-4c3d-4f5a-9b8c-7d6e5f4a3b2c';
const SECRET = 'secret-de-service-de-test-0123456789';
const CONFIG = {
  urlService: 'http://moodle-service:3003',
  secret: SECRET,
  delaiExpirationMs: 70_000,
};

/** Valeurs qui ne doivent jamais apparaître dans un journal ni une erreur. */
const SENSIBLES = {
  email: 'fatoumata.camara@isseg.test',
  prenom: 'Fatoumata',
  nom: 'CAMARA',
};

const PAYLOAD_UTILISATEUR = {
  idnumber: '0f1e2d3c-0000-4000-8000-000000000042',
  ...SENSIBLES,
};

function donnees(
  eventType: string = 'MOODLE_UTILISATEUR_SYNC',
  payload: unknown = { ...PAYLOAD_UTILISATEUR },
) {
  return {
    eventId: EVENT_ID,
    eventType,
    aggregateId: PAYLOAD_UTILISATEUR.idnumber,
    createdAt: '2026-12-23T10:00:00.000Z',
    payload,
  };
}

function job(
  data: ReturnType<typeof donnees> | unknown = donnees(),
  {
    attemptsMade = 0,
    attempts = TENTATIVES_MOODLE_SYNC,
    id = EVENT_ID,
    name,
  }: {
    attemptsMade?: number;
    attempts?: number;
    id?: string;
    name?: string;
  } = {},
): Job {
  const eventType = (data as { eventType?: unknown } | null)?.eventType;
  return {
    id,
    name: name ?? (typeof eventType === 'string' ? eventType : 'inconnu'),
    data,
    attemptsMade,
    opts: { attempts },
  } as unknown as Job;
}

function journalCapture() {
  const lignes: string[] = [];
  const journal: JournalMoodleSync = {
    info: (m) => lignes.push(`INFO ${m}`),
    warn: (m) => lignes.push(`WARN ${m}`),
    error: (m) => lignes.push(`ERROR ${m}`),
  };
  return { journal, lignes };
}

type Reponse = { statut: number; corps: unknown } | (() => Promise<never>);

/** Faux microservice : rejoue les réponses données, dans l'ordre. */
function fetchSimule(...reponses: Reponse[]) {
  let index = 0;
  return jest.fn(async (..._args: Parameters<typeof fetch>) => {
    const reponse = reponses[Math.min(index++, reponses.length - 1)];
    if (typeof reponse === 'function') return reponse();
    return new Response(
      typeof reponse.corps === 'string'
        ? reponse.corps
        : JSON.stringify(reponse.corps),
      { status: reponse.statut },
    );
  });
}

/** Horloge simulée : chaque lecture avance de 125 ms. */
function horloge() {
  let t = 1_000;
  return () => (t += 125);
}

function processeur(
  fetchFaux: ReturnType<typeof fetchSimule>,
  journal: JournalMoodleSync,
) {
  return creerProcesseurMoodleSync({
    config: CONFIG,
    journal,
    fetch: fetchFaux as unknown as typeof fetch,
    maintenant: horloge(),
  });
}

const DEPENDANCE_ABSENTE = {
  statut: 422,
  corps: {
    statusCode: 422,
    error: 'DEPENDANCE_ABSENTE',
    dependance: 'CATEGORIE',
    idnumber: 'b1c2d3e4-0000-4000-8000-000000000001',
    message: 'Catégorie absente de Moodle',
    reessayable: false,
  },
};

/**
 * Rejoue un job comme BullMQ : nouvelle tentative tant que l'erreur n'est
 * pas une UnrecoverableError et que `attempts` n'est pas atteint. Renvoie
 * l'erreur finale et les délais de backoff qui auraient été appliqués.
 */
async function executerCommeBullMQ(
  traiter: (job: Job) => Promise<unknown>,
  options = {
    attempts: TENTATIVES_MOODLE_SYNC,
    backoff: { type: 'exponential', delay: DELAI_BACKOFF_MOODLE_SYNC_MS },
  },
) {
  const delais: number[] = [];
  for (let attemptsMade = 0; ; attemptsMade++) {
    try {
      await traiter(
        job(donnees(), { attemptsMade, attempts: options.attempts }),
      );
      return { erreur: undefined, delais, tentatives: attemptsMade + 1 };
    } catch (erreur) {
      const fait = attemptsMade + 1;
      if (erreur instanceof UnrecoverableError || fait >= options.attempts) {
        return { erreur, delais, tentatives: fait };
      }
      delais.push(
        Backoffs.calculate(
          options.backoff,
          fait,
          erreur as Error,
          {} as Job,
        ) as number,
      );
    }
  }
}

describe('correspondance type → route', () => {
  it.each([
    ['MOODLE_UTILISATEUR_SYNC', '/sync/utilisateurs'],
    ['MOODLE_CATEGORIE_SYNC', '/sync/categories'],
    ['MOODLE_COURS_SYNC', '/sync/cours'],
    ['MOODLE_INSCRIPTION_SYNC', '/sync/inscriptions'],
    ['MOODLE_DESINSCRIPTION_SYNC', '/sync/desinscriptions'],
  ])('%s → POST %s', async (eventType, route) => {
    const fetchFaux = fetchSimule({
      statut: 200,
      corps: { operation: 'CREE' },
    });
    const payload = { idnumber: 'x', autre: 1 };
    await processeur(
      fetchFaux,
      journalCapture().journal,
    )(job(donnees(eventType, payload)));
    const [url, init] = fetchFaux.mock.calls[0];
    expect(url).toBe(`http://moodle-service:3003${route}`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual(payload);
  });

  it('couvre exactement les cinq types émis par l’API', () => {
    expect(Object.keys(ROUTES_MOODLE_SYNC).sort()).toEqual([
      'MOODLE_CATEGORIE_SYNC',
      'MOODLE_COURS_SYNC',
      'MOODLE_DESINSCRIPTION_SYNC',
      'MOODLE_INSCRIPTION_SYNC',
      'MOODLE_UTILISATEUR_SYNC',
    ]);
  });
});

describe('creerProcesseurMoodleSync', () => {
  it("envoie le secret en en-tête et journalise l'eventId, le type, la route, le statut, l'operation, la tentative et la durée", async () => {
    const fetchFaux = fetchSimule({
      statut: 200,
      corps: { moodleId: 42, operation: 'CREE' },
    });
    const { journal, lignes } = journalCapture();
    const resultat = await processeur(fetchFaux, journal)(job());

    expect(resultat).toEqual({ operation: 'CREE', statut: 200 });
    const init = fetchFaux.mock.calls[0][1];
    expect((init?.headers as Record<string, string>)['X-Service-Token']).toBe(
      SECRET,
    );
    expect(lignes).toEqual([
      `INFO eventId=${EVENT_ID} type=MOODLE_UTILISATEUR_SYNC route=/sync/utilisateurs resultat=succes statut=200 operation=CREE tentative=1/5 duree_ms=125`,
    ]);
  });

  it("transmet le délai d'expiration configuré", async () => {
    const timeout = jest.spyOn(AbortSignal, 'timeout');
    await processeur(
      fetchSimule({ statut: 200, corps: { operation: 'INCHANGE' } }),
      journalCapture().journal,
    )(job());
    expect(timeout).toHaveBeenCalledWith(70_000);
    timeout.mockRestore();
  });

  it.each<[string, Reponse, string]>([
    [
      '503',
      { statut: 503, corps: { error: 'MOODLE_INDISPONIBLE' } },
      'motif=moodle_indisponible',
    ],
    ['500', { statut: 500, corps: {} }, 'motif=erreur_serveur'],
    ['422 DEPENDANCE_ABSENTE', DEPENDANCE_ABSENTE, 'dependance=CATEGORIE'],
    [
      'erreur réseau',
      async () => {
        throw Object.assign(new TypeError('fetch failed'), {
          cause: { code: 'ECONNREFUSED' },
        });
      },
      'code=ECONNREFUSED',
    ],
    [
      'délai dépassé',
      async () => {
        throw new DOMException('expiré', 'TimeoutError');
      },
      'motif=delai_depasse',
    ],
  ])(
    '%s : erreur ordinaire, que BullMQ réessaiera',
    async (_cas, reponse, attendu) => {
      const { journal, lignes } = journalCapture();
      const erreur = await processeur(
        fetchSimule(reponse),
        journal,
      )(job()).catch((e: unknown) => e);
      expect(erreur).toBeInstanceOf(Error);
      expect(erreur).not.toBeInstanceOf(UnrecoverableError);
      expect(lignes).toHaveLength(1);
      expect(lignes[0]).toMatch(/^WARN .* resultat=echec_reessayable /);
      expect(lignes[0]).toContain(attendu);
      expect(lignes[0]).toContain('tentative=1/5');
    },
  );

  it.each<[string, Reponse, string]>([
    [
      '422 MOODLE_REJET',
      {
        statut: 422,
        corps: {
          error: 'MOODLE_REJET',
          code: 'shortnametaken',
          message: 'Short name is already used',
        },
      },
      'code=shortnametaken',
    ],
    [
      '400',
      {
        statut: 400,
        corps: { statusCode: 400, message: ['email must be an email'] },
      },
      'ne respecte pas le contrat',
    ],
    [
      '401',
      { statut: 401, corps: { statusCode: 401, message: 'Unauthorized' } },
      'MOODLE_SERVICE_SECRET',
    ],
  ])(
    '%s : UnrecoverableError avec un message clair',
    async (_cas, reponse, attendu) => {
      const { journal, lignes } = journalCapture();
      const erreur = await processeur(
        fetchSimule(reponse),
        journal,
      )(job()).catch((e: unknown) => e);
      expect(erreur).toBeInstanceOf(UnrecoverableError);
      expect((erreur as Error).message).toContain(attendu);
      expect(lignes).toHaveLength(1);
      expect(lignes[0]).toMatch(/^ERROR .* resultat=echec_definitif /);
    },
  );

  it('signale l’abandon à la dernière tentative', async () => {
    const { journal, lignes } = journalCapture();
    const erreur = await processeur(
      fetchSimule(DEPENDANCE_ABSENTE),
      journal,
    )(job(donnees(), { attemptsMade: 4 })).catch((e: unknown) => e);
    expect(erreur).not.toBeInstanceOf(UnrecoverableError);
    expect(lignes[0]).toMatch(
      /^ERROR .* resultat=echec_reessayable_abandon .* tentative=5\/5/,
    );
  });

  it.each([
    ['type inconnu', donnees('MOODLE_INCONNU')],
    ['payload non objet', donnees('MOODLE_COURS_SYNC', 'texte')],
    ['payload absent', { ...donnees(), payload: undefined }],
    ['données nulles', null],
  ])(
    '%s : UnrecoverableError, sans appeler le microservice',
    async (_cas, data) => {
      const fetchFaux = fetchSimule({ statut: 200, corps: {} });
      const { journal, lignes } = journalCapture();
      const erreur = await processeur(
        fetchFaux,
        journal,
      )(job(data)).catch((e: unknown) => e);
      expect(erreur).toBeInstanceOf(UnrecoverableError);
      expect(fetchFaux).not.toHaveBeenCalled();
      expect(lignes).toHaveLength(1);
      expect(lignes[0]).toMatch(/^ERROR jobId=.* resultat=donnees_invalides/);
    },
  );

  it("signale un job dont l'identifiant, le nom ou les options sortent du contrat", async () => {
    const { journal, lignes } = journalCapture();
    await processeur(
      fetchSimule({ statut: 200, corps: { operation: 'CREE' } }),
      journal,
    )(job(donnees(), { id: 'autre-id', name: 'autre-nom', attempts: 1 }));
    const contexte = `eventId=${EVENT_ID} type=MOODLE_UTILISATEUR_SYNC route=/sync/utilisateurs`;
    expect(lignes).toEqual(
      expect.arrayContaining([
        `WARN ${contexte} avertissement=jobId_different_de_eventId`,
        `WARN ${contexte} avertissement=nom_job_different_de_eventType`,
        `WARN ${contexte} avertissement=options_reessai_hors_contrat attempts=1`,
      ]),
    );
  });

  it.each<[string, Reponse]>([
    ['succès', { statut: 200, corps: { operation: 'MIS_A_JOUR' } }],
    [
      '422 MOODLE_REJET citant l’e-mail',
      {
        statut: 422,
        corps: {
          error: 'MOODLE_REJET',
          code: 'usernameexists',
          message: `Le nom d'utilisateur ${SENSIBLES.email} (${SENSIBLES.prenom} ${SENSIBLES.nom}) existe déjà`,
        },
      },
    ],
    [
      '400 citant les champs',
      {
        statut: 400,
        corps: {
          message: [`email ${SENSIBLES.email} invalide`, SENSIBLES.nom],
        },
      },
    ],
    ['401', { statut: 401, corps: { message: `jeton ${SECRET} refusé` } }],
    [
      '503 citant le nom',
      {
        statut: 503,
        corps: { error: 'MOODLE_INDISPONIBLE', message: SENSIBLES.prenom },
      },
    ],
    [
      '200 non JSON citant l’e-mail',
      { statut: 200, corps: `<html>${SENSIBLES.email}</html>` },
    ],
    [
      'erreur réseau citant le secret',
      async () => {
        throw Object.assign(
          new TypeError(`fetch failed ${SECRET} ${SENSIBLES.email}`),
          {
            cause: { code: 'ECONNRESET', message: SENSIBLES.nom },
          },
        );
      },
    ],
  ])(
    'ne laisse ni donnée personnelle ni secret dans les journaux et les erreurs (%s)',
    async (_cas, reponse) => {
      const { journal, lignes } = journalCapture();
      const erreur = await processeur(
        fetchSimule(reponse),
        journal,
      )(job()).catch((e: unknown) => e);
      const traces = [
        ...lignes,
        erreur instanceof Error ? erreur.message : '',
      ].join('\n');
      for (const valeur of [
        SECRET,
        SENSIBLES.email,
        SENSIBLES.prenom,
        SENSIBLES.nom,
        '@isseg.test',
      ]) {
        expect(traces).not.toContain(valeur);
      }
      expect(lignes.length).toBeGreaterThan(0);
    },
  );

  it('ne recopie pas des données invalides dans le journal', async () => {
    const { journal, lignes } = journalCapture();
    await processeur(
      fetchSimule({ statut: 200, corps: {} }),
      journal,
    )(
      job(
        { ...donnees('MOODLE_X'), eventId: `${SENSIBLES.email}\nfaux=1` },
        { id: SENSIBLES.email },
      ),
    ).catch(() => undefined);
    expect(lignes).toEqual([
      'ERROR jobId=illisible resultat=donnees_invalides problemes=2',
    ]);
  });
});

describe('réessais BullMQ (5 tentatives, backoff exponentiel à partir de 60 s)', () => {
  it('réessaie une DEPENDANCE_ABSENTE puis réussit une fois la dépendance créée', async () => {
    const fetchFaux = fetchSimule(DEPENDANCE_ABSENTE, DEPENDANCE_ABSENTE, {
      statut: 200,
      corps: { operation: 'CREE' },
    });
    const resultat = await executerCommeBullMQ(
      processeur(fetchFaux, journalCapture().journal),
    );
    expect(resultat.erreur).toBeUndefined();
    expect(fetchFaux).toHaveBeenCalledTimes(3);
    expect(resultat.delais).toEqual([60_000, 120_000]);
  });

  it('abandonne après 5 tentatives sur un 503 persistant', async () => {
    const fetchFaux = fetchSimule({ statut: 503, corps: {} });
    const resultat = await executerCommeBullMQ(
      processeur(fetchFaux, journalCapture().journal),
    );
    expect(fetchFaux).toHaveBeenCalledTimes(5);
    expect(resultat.delais).toEqual([60_000, 120_000, 240_000, 480_000]);
  });

  it('ne réessaie pas un 422 MOODLE_REJET', async () => {
    const fetchFaux = fetchSimule({
      statut: 422,
      corps: { error: 'MOODLE_REJET', code: 'invalidparameter' },
    });
    const resultat = await executerCommeBullMQ(
      processeur(fetchFaux, journalCapture().journal),
    );
    expect(fetchFaux).toHaveBeenCalledTimes(1);
    expect(resultat.erreur).toBeInstanceOf(UnrecoverableError);
  });
});

describe('createMoodleSyncWorker', () => {
  const WorkerSimule = Worker as unknown as jest.Mock;

  it('ne démarre pas le consommateur quand la synchronisation est désactivée', () => {
    const { journal, lignes } = journalCapture();
    expect(createMoodleSyncWorker({ actif: false }, journal)).toBeUndefined();
    expect(WorkerSimule).not.toHaveBeenCalled();
    expect(lignes).toEqual([
      'INFO synchronisation Moodle désactivée (MOODLE_SYNC_ACTIF=false) : consommateur non démarré',
    ]);
  });

  it.each([1, 4])(
    'démarre le consommateur de la file moodle-sync avec la concurrence %i et le ferme proprement',
    async (concurrence) => {
      const { journal, lignes } = journalCapture();
      const consommateur = createMoodleSyncWorker(
        { actif: true, ...CONFIG, concurrence },
        journal,
      );
      expect(WorkerSimule).toHaveBeenCalledTimes(1);
      expect(WorkerSimule.mock.calls[0][0]).toBe(MOODLE_SYNC_QUEUE_NAME);
      expect(WorkerSimule.mock.calls[0][0]).toBe('moodle-sync');
      expect(WorkerSimule.mock.calls[0][2]).toMatchObject({
        concurrency: concurrence,
      });
      expect(consommateur?.worker.on).toHaveBeenCalledWith(
        'error',
        expect.any(Function),
      );
      expect(lignes.join('\n')).not.toContain(SECRET);
      await consommateur?.fermer();
      expect(consommateur?.worker.close).toHaveBeenCalledTimes(1);
    },
  );
});
