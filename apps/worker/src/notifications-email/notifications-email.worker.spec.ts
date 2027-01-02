import { Backoffs, Job, UnrecoverableError, Worker } from 'bullmq';
import type {
  EnvoyeurEmail,
  MessageEmail,
  ResultatEnvoi,
} from './envoyeur-email';
import {
  MAX_TENTATIVES_EMAIL,
  NOTIFICATIONS_EMAIL_QUEUE_NAME,
  OPTIONS_JOB_NOTIFICATIONS_EMAIL,
} from './notifications-email.constants';
import {
  JournalEmail,
  createNotificationsEmailWorker,
  creerProcesseurNotificationsEmail,
} from './notifications-email.worker';

// Aucun Redis : le Worker BullMQ est remplacé par un simulacre, le reste de
// BullMQ (UnrecoverableError, Backoffs) est conservé.
jest.mock('bullmq', () => {
  const reel = jest.requireActual('bullmq');
  return {
    ...reel,
    Worker: jest
      .fn()
      .mockImplementation(() => ({
        close: jest.fn().mockResolvedValue(undefined),
        on: jest.fn(),
      })),
  };
});

const EVENT_ID = '8b6f2a1e-4c3d-4f5a-9b8c-7d6e5f4a3b2c';

/** Valeurs qui ne doivent jamais apparaître dans un journal ni une erreur. */
const SENSIBLES = {
  destinataires: ['fatoumata.camara@isseg.test', 'mamadou.bah@isseg.test'],
  sujet: 'Résultat confidentiel du conseil',
  texte: 'Note de 7/20 en statistique',
  html: '<p>Note de 7/20 en statistique</p>',
};

function donneesValides() {
  return {
    eventId: EVENT_ID,
    eventType: 'NOTIFICATION_EMAIL',
    aggregateId: 'dossier-42',
    payload: { ...SENSIBLES, destinataires: [...SENSIBLES.destinataires] },
  };
}

function job(
  data: unknown = donneesValides(),
  {
    attemptsMade = 0,
    attempts = MAX_TENTATIVES_EMAIL,
    id = EVENT_ID,
    progress = 0 as unknown,
  } = {},
): Job {
  const simule = {
    id,
    data,
    attemptsMade,
    opts: { attempts },
    progress,
    updateProgress: jest.fn(async (valeur: unknown) => {
      simule.progress = valeur;
    }),
  };
  return simule as unknown as Job;
}

function journalCapture() {
  const lignes: string[] = [];
  const journal: JournalEmail = {
    info: (m) => lignes.push(`INFO ${m}`),
    warn: (m) => lignes.push(`WARN ${m}`),
    error: (m) => lignes.push(`ERROR ${m}`),
  };
  return { journal, lignes };
}

function envoyeurSimule(
  impl: (message: MessageEmail) => Promise<ResultatEnvoi> = async (m) => ({
    acceptes: m.destinataires.length,
    rejetes: 0,
  }),
) {
  const envoyer = jest.fn(impl);
  const envoyeur: EnvoyeurEmail = { envoyer, fermer: jest.fn() };
  return { envoyeur, envoyer };
}

function erreurSmtp(champs: Record<string, unknown>): Error {
  // Le texte imite nodemailer, qui peut citer les adresses refusées.
  return Object.assign(
    new Error(
      `Message failed: 550 5.1.1 <${SENSIBLES.destinataires[0]}> utilisateur inconnu`,
    ),
    champs,
  );
}

/**
 * Rejoue un job comme BullMQ : nouvelle tentative tant que l'erreur n'est
 * pas une UnrecoverableError et que `attempts` n'est pas atteint. Renvoie
 * l'erreur finale et les délais de backoff qui auraient été appliqués.
 */
async function executerCommeBullMQ(
  processeur: (job: Job) => Promise<unknown>,
  options: { attempts: number; backoff: { type: string; delay: number } },
) {
  const delais: number[] = [];
  for (let attemptsMade = 0; ; attemptsMade++) {
    try {
      await processeur(
        job(donneesValides(), { attemptsMade, attempts: options.attempts }),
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

describe('options de réessai de la file notifications-email', () => {
  it('prévoit 3 tentatives au total avec un backoff exponentiel', () => {
    expect(NOTIFICATIONS_EMAIL_QUEUE_NAME).toBe('notifications-email');
    expect(OPTIONS_JOB_NOTIFICATIONS_EMAIL.attempts).toBe(3);
    expect(OPTIONS_JOB_NOTIFICATIONS_EMAIL.backoff).toEqual({
      type: 'exponential',
      delay: 30_000,
    });
  });

  it("réessaie une erreur transitoire jusqu'à 3 tentatives, avec des délais croissants", async () => {
    const { envoyeur, envoyer } = envoyeurSimule(async () => {
      throw erreurSmtp({ code: 'ETIMEDOUT' });
    });
    const { journal } = journalCapture();
    const resultat = await executerCommeBullMQ(
      creerProcesseurNotificationsEmail({ envoyeur, journal }),
      OPTIONS_JOB_NOTIFICATIONS_EMAIL,
    );
    expect(envoyer).toHaveBeenCalledTimes(3);
    expect(resultat.tentatives).toBe(3);
    expect(resultat.delais).toEqual([30_000, 60_000]);
  });

  it('réussit à la deuxième tentative après une coupure', async () => {
    let appels = 0;
    const { envoyeur, envoyer } = envoyeurSimule(async () => {
      appels += 1;
      if (appels === 1) throw erreurSmtp({ code: 'ECONNECTION' });
      return { acceptes: 2, rejetes: 0 };
    });
    const resultat = await executerCommeBullMQ(
      creerProcesseurNotificationsEmail({
        envoyeur,
        journal: journalCapture().journal,
      }),
      OPTIONS_JOB_NOTIFICATIONS_EMAIL,
    );
    expect(resultat.erreur).toBeUndefined();
    expect(envoyer).toHaveBeenCalledTimes(2);
  });

  it('ne réessaie pas une erreur définitive (5xx)', async () => {
    const { envoyeur, envoyer } = envoyeurSimule(async () => {
      throw erreurSmtp({ code: 'EENVELOPE', responseCode: 550 });
    });
    const resultat = await executerCommeBullMQ(
      creerProcesseurNotificationsEmail({
        envoyeur,
        journal: journalCapture().journal,
      }),
      OPTIONS_JOB_NOTIFICATIONS_EMAIL,
    );
    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(resultat.erreur).toBeInstanceOf(UnrecoverableError);
    expect(resultat.delais).toEqual([]);
  });

  it('ne dépasse jamais 3 tentatives, même si le producteur en demande plus', async () => {
    const { envoyeur, envoyer } = envoyeurSimule(async () => {
      throw erreurSmtp({ responseCode: 421 });
    });
    const resultat = await executerCommeBullMQ(
      creerProcesseurNotificationsEmail({
        envoyeur,
        journal: journalCapture().journal,
      }),
      { attempts: 10, backoff: { type: 'exponential', delay: 1 } },
    );
    expect(envoyer).toHaveBeenCalledTimes(3);
    expect(resultat.erreur).toBeInstanceOf(UnrecoverableError);
  });
});

describe('creerProcesseurNotificationsEmail', () => {
  it("envoie le message validé et journalise l'eventId, le nombre de destinataires et le résultat", async () => {
    const { envoyeur, envoyer } = envoyeurSimule();
    const { journal, lignes } = journalCapture();
    const resultat = await creerProcesseurNotificationsEmail({
      envoyeur,
      journal,
    })(job());

    expect(resultat).toEqual({ acceptes: 2, rejetes: 0 });
    expect(envoyer).toHaveBeenCalledWith({ eventId: EVENT_ID, ...SENSIBLES });
    expect(lignes).toEqual([
      `INFO eventId=${EVENT_ID} destinataires=2 resultat=envoye acceptes=2 rejetes=0 tentative=1`,
    ]);
  });

  it('échoue définitivement, sans envoyer, sur des données invalides', async () => {
    const { envoyeur, envoyer } = envoyeurSimule();
    const { journal, lignes } = journalCapture();
    const invalide = {
      ...donneesValides(),
      payload: { ...SENSIBLES, destinataires: [] },
    };

    const erreur = await creerProcesseurNotificationsEmail({
      envoyeur,
      journal,
    })(job(invalide)).catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(UnrecoverableError);
    expect((erreur as Error).message).toContain('payload.destinataires');
    expect(envoyer).not.toHaveBeenCalled();
    expect(lignes).toEqual([
      `ERROR jobId=${EVENT_ID} resultat=donnees_invalides problemes=1`,
    ]);
  });

  it('lève une erreur ordinaire (réessayable) sur une erreur transitoire', async () => {
    const { envoyeur } = envoyeurSimule(async () => {
      throw erreurSmtp({ code: 'ETIMEDOUT' });
    });
    const { journal, lignes } = journalCapture();
    const erreur = await creerProcesseurNotificationsEmail({
      envoyeur,
      journal,
    })(job()).catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(Error);
    expect(erreur).not.toBeInstanceOf(UnrecoverableError);
    expect(lignes).toEqual([
      `WARN eventId=${EVENT_ID} destinataires=2 resultat=echec_transitoire code=ETIMEDOUT reponse=aucune tentative=1/3`,
    ]);
  });

  it("signale un job dont les options ou l'identifiant sortent du contrat", async () => {
    const { envoyeur } = envoyeurSimule();
    const { journal, lignes } = journalCapture();
    await creerProcesseurNotificationsEmail({ envoyeur, journal })(
      job(donneesValides(), { attempts: 1, id: 'autre-id' }),
    );
    expect(lignes).toContain(
      `WARN eventId=${EVENT_ID} destinataires=2 avertissement=jobId_different_de_eventId`,
    );
    expect(lignes).toContain(
      `WARN eventId=${EVENT_ID} destinataires=2 avertissement=options_reessai_hors_contrat attempts=1`,
    );
  });

  it("n'envoie pas deux fois un message repris après un arrêt du worker", async () => {
    const { envoyeur, envoyer } = envoyeurSimule();
    const { journal, lignes } = journalCapture();
    const processeur = creerProcesseurNotificationsEmail({ envoyeur, journal });
    const repris = job();

    await processeur(repris);
    // Le worker s'arrête ici ; BullMQ confie le même job à un autre.
    const resultat = await processeur(repris);

    expect(envoyer).toHaveBeenCalledTimes(1);
    expect(resultat).toEqual({ acceptes: 2, rejetes: 0 });
    expect(lignes[1]).toContain('resultat=deja_envoye');
    expect(JSON.stringify(repris.progress)).not.toContain('@');
  });

  it("ne pose aucune trace d'envoi quand l'envoi échoue", async () => {
    const { envoyeur } = envoyeurSimule(async () => {
      throw erreurSmtp({ code: 'ETIMEDOUT' });
    });
    const enEchec = job();
    await expect(
      creerProcesseurNotificationsEmail({
        envoyeur,
        journal: journalCapture().journal,
      })(enEchec),
    ).rejects.toThrow();
    expect(enEchec.updateProgress).not.toHaveBeenCalled();
  });

  it("réussit même si la trace d'envoi ne peut pas être enregistrée", async () => {
    const { envoyeur } = envoyeurSimule();
    const { journal, lignes } = journalCapture();
    const sansTrace = job();
    (sansTrace.updateProgress as jest.Mock).mockRejectedValue(
      new Error('Redis injoignable'),
    );
    await expect(
      creerProcesseurNotificationsEmail({ envoyeur, journal })(sansTrace),
    ).resolves.toEqual({ acceptes: 2, rejetes: 0 });
    expect(lignes[0]).toContain('avertissement=trace_envoi_non_enregistree');
  });

  it('journalise un envoi simulé (mode journal) comme tel', async () => {
    const { envoyeur } = envoyeurSimule(async () => ({
      acceptes: 2,
      rejetes: 0,
      simule: true,
    }));
    const { journal, lignes } = journalCapture();
    await creerProcesseurNotificationsEmail({ envoyeur, journal })(job());
    expect(lignes[0]).toContain('resultat=journal_seulement');
  });

  it.each([
    ['succès', async () => ({ acceptes: 1, rejetes: 1 })],
    [
      'erreur définitive',
      async () =>
        Promise.reject(erreurSmtp({ code: 'EENVELOPE', responseCode: 550 })),
    ],
    [
      'erreur transitoire',
      async () => Promise.reject(erreurSmtp({ code: 'ESOCKET' })),
    ],
    [
      'erreur transitoire, dernière tentative',
      async () => Promise.reject(erreurSmtp({ responseCode: 451 })),
    ],
  ])(
    'ne laisse aucun contenu sensible dans les journaux ni les erreurs (%s)',
    async (_cas, impl) => {
      const { envoyeur } = envoyeurSimule(impl as () => Promise<ResultatEnvoi>);
      const { journal, lignes } = journalCapture();
      const erreur = await creerProcesseurNotificationsEmail({
        envoyeur,
        journal,
      })(
        job(donneesValides(), {
          attemptsMade: _cas.includes('dernière') ? 2 : 0,
        }),
      ).catch((e: unknown) => e);

      const traces = [
        ...lignes,
        erreur instanceof Error ? erreur.message : '',
      ].join('\n');
      for (const valeur of [
        ...SENSIBLES.destinataires,
        SENSIBLES.sujet,
        SENSIBLES.texte,
        '7/20',
      ]) {
        expect(traces).not.toContain(valeur);
      }
      expect(traces).not.toContain('@isseg.test');
      expect(lignes.length).toBeGreaterThan(0);
    },
  );

  it('ne recopie pas les données invalides dans le journal', async () => {
    const { envoyeur } = envoyeurSimule();
    const { journal, lignes } = journalCapture();
    await creerProcesseurNotificationsEmail({ envoyeur, journal })(
      job(
        {
          ...donneesValides(),
          eventId: 'x@isseg.test\nfaux=1',
          payload: { ...SENSIBLES, sujet: '' },
        },
        {
          id: 'x@isseg.test',
        },
      ),
    ).catch(() => undefined);
    expect(lignes.join('\n')).not.toContain('@isseg.test');
    expect(lignes).toEqual([
      'ERROR jobId=illisible resultat=donnees_invalides problemes=2',
    ]);
  });
});

describe('createNotificationsEmailWorker', () => {
  const WorkerSimule = Worker as unknown as jest.Mock;

  it('ne démarre pas le consommateur quand les e-mails sont désactivés', () => {
    const { journal, lignes } = journalCapture();
    expect(
      createNotificationsEmailWorker({ actif: false }, journal),
    ).toBeUndefined();
    expect(WorkerSimule).not.toHaveBeenCalled();
    expect(lignes).toEqual([
      'INFO e-mails désactivés (EMAILS_ACTIFS=false) : consommateur non démarré',
    ]);
  });

  it('démarre le consommateur de la file notifications-email et le ferme proprement', async () => {
    const { journal } = journalCapture();
    const consommateur = createNotificationsEmailWorker(
      {
        actif: true,
        mode: 'journal',
        concurrence: 4,
        parMinute: 0,
        domainesExclus: ['invalid'],
      },
      journal,
    );
    expect(WorkerSimule).toHaveBeenCalledTimes(1);
    expect(WorkerSimule.mock.calls[0][2]).toMatchObject({ concurrency: 4 });
    expect(WorkerSimule.mock.calls[0][2]).not.toHaveProperty('limiter');
    expect(WorkerSimule.mock.calls[0][0]).toBe('notifications-email');
    await consommateur?.fermer();
    expect(consommateur?.worker.close).toHaveBeenCalledTimes(1);
  });

  it('applique le plafond de messages par minute', () => {
    createNotificationsEmailWorker(
      {
        actif: true,
        mode: 'journal',
        concurrence: 1,
        parMinute: 60,
        domainesExclus: ['invalid'],
      },
      journalCapture().journal,
    );
    expect(WorkerSimule.mock.calls[0][2]).toMatchObject({
      limiter: { max: 60, duration: 60_000 },
    });
  });
});

describe('domaines exclus', () => {
  const avec = (destinataires: string[]) => ({
    ...donneesValides(),
    payload: { ...SENSIBLES, destinataires },
  });

  it("retire les destinataires d'un domaine exclu et de ses sous-domaines", async () => {
    const { envoyeur, envoyer } = envoyeurSimule();
    const { journal, lignes } = journalCapture();
    const traiter = creerProcesseurNotificationsEmail({
      envoyeur,
      journal,
      domainesExclus: ['invalid', 'exclu.test'],
    });
    await expect(
      traiter(
        job(
          avec([
            'a@demo.isseg.INVALID',
            'b@exclu.test',
            'c@nonexclu.test',
            'd@exclu.test.org',
          ]),
        ),
      ),
    ).resolves.toEqual({ acceptes: 2, rejetes: 0 });
    expect(envoyer.mock.calls[0][0].destinataires).toEqual([
      'c@nonexclu.test',
      'd@exclu.test.org',
    ]);
    expect(lignes.join()).toContain('domaines_exclus=2');
    expect(lignes.join()).not.toContain('@');
  });

  it("termine le job sans contacter le serveur s'il ne reste personne", async () => {
    const { envoyeur, envoyer } = envoyeurSimule();
    const { journal } = journalCapture();
    const traiter = creerProcesseurNotificationsEmail({
      envoyeur,
      journal,
      domainesExclus: ['invalid'],
    });
    await expect(
      traiter(job(avec(['a@demo.isseg.invalid']))),
    ).resolves.toEqual({ acceptes: 0, rejetes: 0 });
    expect(envoyer).not.toHaveBeenCalled();
  });
});
