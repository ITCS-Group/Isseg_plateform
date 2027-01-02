import { Logger } from '@nestjs/common';
import { OutboxEventStatus } from '@prisma/client';
import type { PrismaService } from '../database/prisma/prisma.service';
import {
  DELAI_REPORT_INITIAL_MS,
  DELAI_REPORT_MAX_MS,
  delaiAvantNouvelleTentative,
  type EvenementReserve,
  LONGUEUR_MAX_ERREUR,
  messageErreurSur,
  OutboxRelaisService,
} from './outbox-relais.service';
import type { ConfigOutbox, ConfigRedis } from './outbox.config';
import {
  FILES_OUTBOX,
  OPTIONS_FILES_OUTBOX,
  type RegistreOutbox,
} from './outbox.evenements';
import type { PublicateurFiles } from './publicateur-files';

const MAINTENANT = new Date('2026-12-22T10:00:00.000Z');
const RESERVE_A = new Date('2026-12-22T09:59:59.000Z');

const CONFIG: ConfigOutbox = {
  relaisActif: true,
  intervalleMs: 1_000,
  tailleLot: 10,
  tentativesMax: 3,
  delaiRepriseMs: 60_000,
};

const REDIS: ConfigRedis = { host: 'redis', port: 6379, password: 'mdp-redis-secret' };

/** Registre de test : un type e-mail, un type Moodle, un type journal, un type non réessayable. */
const REGISTRE: RegistreOutbox = {
  evenements: {
    EmailNotificationRequested: { file: FILES_OUTBOX.NOTIFICATIONS_EMAIL },
    MoodleCoursValide: { file: FILES_OUTBOX.MOODLE_SYNC },
    DossierInscriptionSubmitted: { file: null },
    PaiementEnregistre: { file: FILES_OUTBOX.NOTIFICATIONS_EMAIL },
  },
  nonReessayables: new Set(['PaiementEnregistre']),
  optionsFiles: OPTIONS_FILES_OUTBOX,
};

function evenement(surcharge: Partial<EvenementReserve> = {}): EvenementReserve {
  return {
    id: 'evt-1',
    aggregateId: 'agg-1',
    eventType: 'EmailNotificationRequested',
    payload: { destinataires: ['a@isseg.local'], sujet: 'S', texte: 'T' },
    attempts: 0,
    createdAt: new Date('2026-12-22T09:00:00.000Z'),
    ordre: 1,
    lockedAt: RESERVE_A,
    ...surcharge,
  };
}

class RelaisTest extends OutboxRelaisService {
  protected maintenant(): Date {
    return new Date(MAINTENANT);
  }
}

function construire(options: { config?: Partial<ConfigOutbox>; registre?: RegistreOutbox } = {}) {
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    outboxEvent: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      count: jest.fn().mockResolvedValue(0),
    },
  };
  const publicateur: jest.Mocked<PublicateurFiles> = {
    publier: jest.fn().mockResolvedValue(undefined),
    echecs: jest.fn().mockResolvedValue([]),
    retirer: jest.fn().mockResolvedValue(undefined),
    avancement: jest.fn().mockResolvedValue('TERMINE'),
    fermer: jest.fn().mockResolvedValue(undefined),
  };
  const relais = new RelaisTest(
    prisma as unknown as PrismaService,
    { ...CONFIG, ...options.config },
    REDIS,
    options.registre ?? REGISTRE,
    publicateur,
  );
  // Les mises à jour de reprise (updateMany sans id) sont filtrées pour ne
  // garder que celles qui portent sur un événement réservé.
  const misesAJour = () =>
    prisma.outboxEvent.updateMany.mock.calls
      .map(([arg]) => arg)
      .filter((arg) => arg.where.id !== undefined);
  return { relais, prisma, publicateur, misesAJour };
}

describe('OutboxRelaisService — réservation', () => {
  it('réserve un lot PENDING disponible par UPDATE … FOR UPDATE SKIP LOCKED RETURNING, paramétré', async () => {
    const { relais, prisma } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement()]);

    const lot = await relais.reserver();

    expect(lot).toHaveLength(1);
    const [morceaux, ...valeurs] = prisma.$queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    const sql = morceaux.join('?').replace(/\s+/g, ' ');
    expect(sql).toContain(`WITH reserves AS ( UPDATE "OutboxEvent" SET "status" = 'PROCESSING', "lockedAt" = ?`);
    expect(sql).toContain(`WHERE "status" = 'PENDING' AND "availableAt" <= ?`);
    expect(sql).toContain('ORDER BY "ordre" ASC LIMIT ? FOR UPDATE SKIP LOCKED');
    expect(sql).toContain(
      'RETURNING "id", "aggregateId", "eventType", "payload", "attempts", "createdAt", "ordre", "lockedAt" )',
    );
    // UPDATE … RETURNING ne garantit aucun ordre : le lot est retrié par la CTE.
    expect(sql.trim()).toMatch(/SELECT \* FROM reserves ORDER BY "ordre" ASC$/);
    // Valeurs passées en paramètres, jamais concaténées dans le SQL.
    expect(valeurs).toEqual([MAINTENANT, MAINTENANT, CONFIG.tailleLot]);
  });
});

describe('OutboxRelaisService — échecs du worker', () => {
  function avecEchec(options: Parameters<typeof construire>[0] = {}) {
    const essai = construire(options);
    essai.publicateur.echecs.mockImplementation((file) =>
      Promise.resolve(file === 'moodle-sync' ? [{ id: 'evt-9', motif: 'moodle_indisponible' }] : []),
    );
    return essai;
  }

  it('passe l’événement en FAILED avec le motif, puis retire le job pour permettre la relance', async () => {
    const { relais, prisma, publicateur } = avecEchec();

    await expect(relais.releverEchecs()).resolves.toBe(1);

    expect(prisma.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: { id: 'evt-9', status: OutboxEventStatus.PROCESSED },
      data: {
        status: OutboxEventStatus.FAILED,
        lastError: 'Abandonné par le worker, à relancer. Dernier motif : moodle_indisponible',
      },
    });
    expect(publicateur.retirer).toHaveBeenCalledWith('moodle-sync', 'evt-9');
    expect(prisma.outboxEvent.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      publicateur.retirer.mock.invocationCallOrder[0],
    );
  });

  it('événement déjà relancé : son statut est respecté, le job qui bloquerait est retiré', async () => {
    const { relais, prisma, publicateur } = avecEchec();
    prisma.outboxEvent.updateMany.mockResolvedValue({ count: 0 });
    prisma.outboxEvent.count.mockResolvedValue(1);

    await expect(relais.releverEchecs()).resolves.toBe(0);
    expect(publicateur.retirer).toHaveBeenCalledWith('moodle-sync', 'evt-9');
  });

  it('job d’une autre base : laissé en place', async () => {
    const { relais, prisma, publicateur } = avecEchec();
    prisma.outboxEvent.updateMany.mockResolvedValue({ count: 0 });

    await expect(relais.releverEchecs()).resolves.toBe(0);
    expect(publicateur.retirer).not.toHaveBeenCalled();
  });

  it.each([
    ['échec déjà signalé par le worker : événement inchangé', [], 0],
    ['échec jamais signalé : passé en FAILED', [{}], 1],
  ])('document PDF, %s, job retiré', async (_cas, enSuspens, attendu) => {
    const { relais, prisma, publicateur } = construire();
    publicateur.echecs.mockImplementation((file) =>
      Promise.resolve(file === 'documents-pdf' ? [{ id: 'evt-9', motif: 'secret_refuse' }] : []),
    );
    prisma.$queryRaw.mockResolvedValue(enSuspens);
    prisma.outboxEvent.count.mockResolvedValue(1);

    await expect(relais.releverEchecs()).resolves.toBe(attendu);
    expect(prisma.outboxEvent.updateMany).toHaveBeenCalledTimes(attendu);
    expect(publicateur.retirer).toHaveBeenCalledWith('documents-pdf', 'evt-9');
  });

  it('un relevé impossible n’empêche pas la publication, et n’est retenté qu’une minute après', async () => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { relais, prisma, publicateur } = construire();
    publicateur.echecs.mockRejectedValue(new Error('Redis injoignable'));
    try {
      relais.onApplicationBootstrap();
      await jest.advanceTimersByTimeAsync(CONFIG.intervalleMs * 3 + 10);
      expect(publicateur.echecs).toHaveBeenCalledTimes(1);
      expect(prisma.$queryRaw.mock.calls.length).toBeGreaterThan(1);
    } finally {
      await relais.onModuleDestroy();
      jest.useRealTimers();
    }
  });
});

describe('OutboxRelaisService — publication', () => {
  it("publie dans la file du type avec jobId = id de l'événement, puis passe en PROCESSED", async () => {
    const { relais, prisma, publicateur, misesAJour } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement()]);

    const bilan = await relais.executerCycle();

    expect(publicateur.publier).toHaveBeenCalledWith(
      'notifications-email',
      'EmailNotificationRequested',
      {
        eventId: 'evt-1',
        eventType: 'EmailNotificationRequested',
        aggregateId: 'agg-1',
        createdAt: '2026-12-22T09:00:00.000Z',
        payload: { destinataires: ['a@isseg.local'], sujet: 'S', texte: 'T' },
      },
      { jobId: 'evt-1', tentatives: 3, delaiReessaiMs: 30_000 },
    );
    expect(misesAJour()).toEqual([
      {
        where: { id: 'evt-1', status: OutboxEventStatus.PROCESSING, lockedAt: RESERVE_A },
        data: {
          status: OutboxEventStatus.PROCESSED,
          processedAt: MAINTENANT,
          lastError: null,
          lockedAt: null,
        },
      },
    ]);
    expect(bilan).toMatchObject({ reserves: 1, publies: 1, echoues: 0, reportes: 0 });
  });

  it('route un type Moodle vers la file moodle-sync (extension du registre)', async () => {
    const { relais, prisma, publicateur } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement({ eventType: 'MoodleCoursValide' })]);

    await relais.executerCycle();

    expect(publicateur.publier).toHaveBeenCalledWith(
      'moodle-sync',
      'MoodleCoursValide',
      expect.objectContaining({ eventId: 'evt-1' }),
      { jobId: 'evt-1', tentatives: 5, delaiReessaiMs: 60_000 },
    );
  });

  it('marque PROCESSED sans publier un événement de journal sans file', async () => {
    const { relais, prisma, publicateur, misesAJour } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement({ eventType: 'DossierInscriptionSubmitted' })]);

    const bilan = await relais.executerCycle();

    expect(publicateur.publier).not.toHaveBeenCalled();
    expect(misesAJour()[0].data).toMatchObject({ status: OutboxEventStatus.PROCESSED });
    expect(bilan.sansFile).toBe(1);
  });

  it('passe en FAILED, avec un message clair, un type absent du registre', async () => {
    const { relais, prisma, publicateur, misesAJour } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement({ eventType: 'TypeInconnu' })]);

    const bilan = await relais.executerCycle();

    expect(publicateur.publier).not.toHaveBeenCalled();
    const { data } = misesAJour()[0];
    expect(data.status).toBe(OutboxEventStatus.FAILED);
    expect(data.lastError).toContain("Type d'événement inconnu « TypeInconnu »");
    expect(data.lastError).toContain('aucune file associée');
    expect(bilan.echoues).toBe(1);
  });

  it("ne confond pas un type inconnu avec une propriété héritée d'Object", async () => {
    const { relais, prisma, misesAJour } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement({ eventType: 'toString' })]);

    await relais.executerCycle();

    expect(misesAJour()[0].data.status).toBe(OutboxEventStatus.FAILED);
  });

  it('ne fait rien sans événement à relayer', async () => {
    const { relais, publicateur, misesAJour } = construire();

    const bilan = await relais.executerCycle();

    expect(publicateur.publier).not.toHaveBeenCalled();
    expect(misesAJour()).toEqual([]);
    expect(bilan.reserves).toBe(0);
  });

  it("signale une réservation perdue sans erreur (événement repris par une autre instance)", async () => {
    const { relais, prisma } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement()]);
    prisma.outboxEvent.updateMany.mockResolvedValue({ count: 0 });

    await expect(relais.executerCycle()).resolves.toMatchObject({ publies: 1 });
  });
});

describe('OutboxRelaisService — échec de publication', () => {
  it('incrémente attempts, enregistre une erreur sans secret et remet en PENDING avec délai', async () => {
    const { relais, prisma, publicateur, misesAJour } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement({ attempts: 0 })]);
    publicateur.publier.mockRejectedValue(
      new Error('connexion redis://user:mdp-redis-secret@redis:6379 refusée\n    at pile'),
    );

    const bilan = await relais.executerCycle();

    const { where, data } = misesAJour()[0];
    expect(where).toEqual({ id: 'evt-1', status: OutboxEventStatus.PROCESSING, lockedAt: RESERVE_A });
    expect(data).toEqual({
      status: OutboxEventStatus.PENDING,
      attempts: 1,
      availableAt: new Date(MAINTENANT.getTime() + DELAI_REPORT_INITIAL_MS),
      lastError: 'Error: connexion redis://***@redis:6379 refusée',
      lockedAt: null,
    });
    expect(data.lastError).not.toContain('mdp-redis-secret');
    expect(bilan.reportes).toBe(1);
  });

  it('réessaie au cycle suivant puis passe en FAILED au-delà du maximum de tentatives', async () => {
    const { relais, prisma, publicateur, misesAJour } = construire();
    publicateur.publier.mockRejectedValue(new Error('ECONNREFUSED'));

    // 2ᵉ tentative (attempts = 1 en base) : toujours réessayable, délai doublé.
    prisma.$queryRaw.mockResolvedValueOnce([evenement({ attempts: 1 })]);
    await relais.executerCycle();
    expect(misesAJour()[0].data).toMatchObject({
      status: OutboxEventStatus.PENDING,
      attempts: 2,
      availableAt: new Date(MAINTENANT.getTime() + 2 * DELAI_REPORT_INITIAL_MS),
    });

    // 3ᵉ tentative = OUTBOX_TENTATIVES_MAX : FAILED.
    prisma.$queryRaw.mockResolvedValueOnce([evenement({ attempts: 2 })]);
    const bilan = await relais.executerCycle();
    const data = misesAJour()[1].data;
    expect(data).toMatchObject({ status: OutboxEventStatus.FAILED, attempts: 3 });
    expect(data.availableAt).toBeUndefined();
    expect(bilan.echoues).toBe(1);
  });

  it('passe en FAILED dès le premier échec un type non réessayable, publié avec une seule tentative', async () => {
    const { relais, prisma, publicateur, misesAJour } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement({ eventType: 'PaiementEnregistre' })]);
    publicateur.publier.mockRejectedValue(new Error('ECONNREFUSED'));

    await relais.executerCycle();

    expect(publicateur.publier.mock.calls[0][3]).toMatchObject({ tentatives: 1 });
    expect(misesAJour()[0].data).toMatchObject({ status: OutboxEventStatus.FAILED, attempts: 1 });
  });

  it('rend le reste du lot sans compter de tentative après un échec', async () => {
    const { relais, prisma, publicateur, misesAJour } = construire();
    prisma.$queryRaw.mockResolvedValue([
      evenement({ id: 'evt-1' }),
      evenement({ id: 'evt-2' }),
      evenement({ id: 'evt-3' }),
    ]);
    publicateur.publier.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('panne'));

    const bilan = await relais.executerCycle();

    expect(publicateur.publier).toHaveBeenCalledTimes(2);
    expect(misesAJour().map((m) => [m.where.id, m.data.status, m.data.attempts])).toEqual([
      ['evt-1', OutboxEventStatus.PROCESSED, undefined],
      ['evt-2', OutboxEventStatus.PENDING, 1],
      ['evt-3', OutboxEventStatus.PENDING, undefined],
    ]);
    expect(bilan).toMatchObject({ publies: 1, reportes: 1, liberes: 1 });
  });
});

describe('OutboxRelaisService — reprise des PROCESSING bloqués', () => {
  const seuil = new Date(MAINTENANT.getTime() - CONFIG.delaiRepriseMs);

  it('repasse en PENDING les événements bloqués au-delà du délai, FAILED si non réessayables ou épuisés', async () => {
    const { relais, prisma } = construire();
    prisma.outboxEvent.updateMany
      .mockResolvedValueOnce({ count: 1 }) // non réessayables
      .mockResolvedValueOnce({ count: 2 }) // tentatives épuisées
      .mockResolvedValueOnce({ count: 4 }); // repris

    const bilan = await relais.executerCycle();

    const appels = prisma.outboxEvent.updateMany.mock.calls.map(([arg]) => arg);
    const bloque = { status: OutboxEventStatus.PROCESSING, lockedAt: { lt: seuil } };
    expect(appels[0]).toEqual({
      where: { ...bloque, eventType: { in: ['PaiementEnregistre'] } },
      data: expect.objectContaining({ status: OutboxEventStatus.FAILED, attempts: { increment: 1 } }),
    });
    expect(appels[1]).toEqual({
      where: { ...bloque, attempts: { gte: CONFIG.tentativesMax - 1 } },
      data: expect.objectContaining({ status: OutboxEventStatus.FAILED }),
    });
    expect(appels[2]).toEqual({
      where: bloque,
      data: expect.objectContaining({
        status: OutboxEventStatus.PENDING,
        lockedAt: null,
        availableAt: MAINTENANT,
        attempts: { increment: 1 },
      }),
    });
    expect(bilan).toMatchObject({ abandonnesApresBlocage: 3, repris: 4 });
  });

  it("ignore l'étape des non réessayables quand la liste est vide", async () => {
    const { relais, prisma } = construire({ registre: { ...REGISTRE, nonReessayables: new Set() } });

    await relais.executerCycle();

    const appels = prisma.outboxEvent.updateMany.mock.calls.map(([arg]) => arg);
    expect(appels).toHaveLength(2);
    expect(appels.some((a) => a.where.eventType !== undefined)).toBe(false);
  });
});

describe('OutboxRelaisService — activation', () => {
  afterEach(() => jest.useRealTimers());

  it("désactivé : aucun cycle, aucune requête, aucune publication", async () => {
    jest.useFakeTimers();
    const { relais, prisma, publicateur } = construire({ config: { relaisActif: false } });

    relais.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(10 * CONFIG.intervalleMs);

    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.outboxEvent.updateMany).not.toHaveBeenCalled();
    expect(publicateur.publier).not.toHaveBeenCalled();
    await relais.onModuleDestroy();
  });

  it("actif : un cycle par intervalle, arrêt propre à l'extinction", async () => {
    jest.useFakeTimers();
    const { relais, prisma, publicateur } = construire();

    relais.onApplicationBootstrap();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(CONFIG.intervalleMs);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(CONFIG.intervalleMs);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);

    await relais.onModuleDestroy();
    await jest.advanceTimersByTimeAsync(5 * CONFIG.intervalleMs);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(publicateur.fermer).toHaveBeenCalled();
  });

  it('lot plein : le cycle suivant part aussitôt, puis reprend l’intervalle', async () => {
    jest.useFakeTimers();
    const { relais, prisma, publicateur } = construire({ config: { tailleLot: 2 } });
    const lot = () => [evenement({ id: 'evt-1' }), evenement({ id: 'evt-2', ordre: 2 })];
    prisma.$queryRaw.mockResolvedValueOnce(lot()).mockResolvedValueOnce(lot()).mockResolvedValueOnce([evenement()]);

    relais.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(CONFIG.intervalleMs + 10);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
    expect(publicateur.publier).toHaveBeenCalledTimes(5);
    await jest.advanceTimersByTimeAsync(CONFIG.intervalleMs);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(4);
    await relais.onModuleDestroy();
  });

  it('lot plein en échec (Redis coupé) : l’intervalle est respecté', async () => {
    jest.useFakeTimers();
    const { relais, prisma, publicateur } = construire({ config: { tailleLot: 2 } });
    prisma.$queryRaw.mockResolvedValue([evenement({ id: 'evt-1' }), evenement({ id: 'evt-2', ordre: 2 })]);
    publicateur.publier.mockRejectedValue(new Error('Redis coupé'));

    relais.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(CONFIG.intervalleMs + 10);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    await relais.onModuleDestroy();
  });

  it('désactivé en production : avertissement', () => {
    const { relais } = construire({ config: { relaisActif: false } });
    const avertir = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    relais.onApplicationBootstrap();
    expect(avertir).not.toHaveBeenCalled();
    jest.spyOn(relais as unknown as { enProduction(): boolean }, 'enProduction').mockReturnValue(true);
    relais.onApplicationBootstrap();
    expect(avertir).toHaveBeenCalledWith(expect.stringContaining('OUTBOX_RELAIS_ACTIF=false'));
    avertir.mockRestore();
  });

  it('un cycle en erreur (base indisponible) ne stoppe pas le relais', async () => {
    jest.useFakeTimers();
    const { relais, prisma } = construire();
    prisma.outboxEvent.updateMany.mockRejectedValueOnce(new Error('base indisponible'));

    relais.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(CONFIG.intervalleMs);
    await jest.advanceTimersByTimeAsync(CONFIG.intervalleMs);

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    await relais.onModuleDestroy();
  });
});

describe('utilitaires du relais', () => {
  it('messageErreurSur : première ligne, secrets masqués, longueur bornée', () => {
    expect(messageErreurSur(new Error('a\nb'))).toBe('Error: a');
    expect(messageErreurSur('motdepasse=xyz', ['xyz'])).toBe('motdepasse=***');
    expect(messageErreurSur({})).toBe('Erreur inconnue');
    const long = messageErreurSur(new Error('x'.repeat(2_000)));
    expect(long).toHaveLength(LONGUEUR_MAX_ERREUR);
  });

  it('delaiAvantNouvelleTentative : double à chaque échec, plafonné', () => {
    expect(delaiAvantNouvelleTentative(1)).toBe(DELAI_REPORT_INITIAL_MS);
    expect(delaiAvantNouvelleTentative(3)).toBe(4 * DELAI_REPORT_INITIAL_MS);
    expect(delaiAvantNouvelleTentative(40)).toBe(DELAI_REPORT_MAX_MS);
  });
});

describe('OutboxRelaisService — réveil du worker', () => {
  const reveilWorkerUrl = 'https://worker.isseg.test/health';
  let appel: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    appel = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response('{}'));
  });
  afterEach(() => {
    jest.useRealTimers();
    appel.mockRestore();
  });

  it('appelle le worker au démarrage, puis seulement après un cycle qui a publié', async () => {
    const { relais, prisma } = construire({ config: { reveilWorkerUrl } });
    relais.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(1_000);
    expect(appel).toHaveBeenCalledTimes(1);
    expect(appel).toHaveBeenCalledWith(reveilWorkerUrl, expect.objectContaining({ redirect: 'manual' }));

    prisma.$queryRaw.mockResolvedValueOnce([evenement()]);
    await jest.advanceTimersByTimeAsync(1_000);
    expect(appel).toHaveBeenCalledTimes(2);
    await relais.onModuleDestroy();
  });

  it("n'appelle rien sans adresse configurée", async () => {
    const { relais, prisma } = construire();
    prisma.$queryRaw.mockResolvedValue([evenement()]);
    relais.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(2_000);
    expect(appel).not.toHaveBeenCalled();
    await relais.onModuleDestroy();
  });

  it("un réveil lent ou en échec n'arrête pas les publications et n'est pas doublé", async () => {
    const avertir = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    let echouer: (erreur: Error) => void = () => undefined;
    appel.mockImplementation(() => new Promise((_, rejeter) => (echouer = rejeter)));
    const { relais, prisma, publicateur } = construire({ config: { reveilWorkerUrl } });
    prisma.$queryRaw.mockResolvedValue([evenement()]);
    relais.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(3_000);
    expect(publicateur.publier).toHaveBeenCalledTimes(3);
    expect(appel).toHaveBeenCalledTimes(1);

    echouer(new Error('hôte injoignable'));
    await jest.advanceTimersByTimeAsync(1_000);
    expect(avertir).toHaveBeenCalledWith(expect.stringContaining('Réveil du worker impossible'));
    expect(appel).toHaveBeenCalledTimes(2);
    await relais.onModuleDestroy();
    avertir.mockRestore();
  });
});
