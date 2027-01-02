import { Queue } from 'bullmq';
import { REDIS_DELAI_EXPIRATION_MS } from './outbox.config';
import {
  avecDelai,
  DELAI_PUBLICATION_MS,
  optionsConnexionRedis,
  PublicateurBullMQ,
} from './publicateur-files';

jest.mock('bullmq', () => ({
  Queue: jest.fn().mockImplementation(() => ({
    add: jest.fn().mockResolvedValue({ id: 'job' }),
    close: jest.fn().mockResolvedValue(undefined),
    on: jest.fn(),
  })),
}));

const QueueMock = Queue as unknown as jest.Mock;

const ENVELOPPE = {
  eventId: 'evt-1',
  eventType: 'EmailNotificationRequested',
  aggregateId: 'agg-1',
  createdAt: '2026-12-22T09:00:00.000Z',
  payload: { destinataires: ['a@isseg.local'], sujet: 'S', texte: 'T' },
};

describe('PublicateurBullMQ', () => {
  it("n'ouvre aucune connexion avant la première publication", () => {
    new PublicateurBullMQ({ host: 'redis', port: 6379 });
    expect(QueueMock).not.toHaveBeenCalled();
  });

  it('crée la file à la demande, avec délais explicites, puis la réutilise', async () => {
    const publicateur = new PublicateurBullMQ({ host: 'redis', port: 6380, password: 'secret' });
    const options = { jobId: 'evt-1', tentatives: 3, delaiReessaiMs: 30_000 };

    await publicateur.publier('notifications-email', 'EmailNotificationRequested', ENVELOPPE, options);
    await publicateur.publier('notifications-email', 'EmailNotificationRequested', ENVELOPPE, options);

    expect(QueueMock).toHaveBeenCalledTimes(1);
    expect(QueueMock).toHaveBeenCalledWith('notifications-email', {
      connection: {
        host: 'redis',
        port: 6380,
        password: 'secret',
        connectTimeout: REDIS_DELAI_EXPIRATION_MS,
        commandTimeout: REDIS_DELAI_EXPIRATION_MS,
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
      },
    });
    const file = QueueMock.mock.results[0].value;
    expect(file.on).toHaveBeenCalledWith('error', expect.any(Function));
    expect(file.add).toHaveBeenCalledWith('EmailNotificationRequested', ENVELOPPE, {
      jobId: 'evt-1',
      attempts: 3,
      backoff: { type: 'exponential', delay: 30_000 },
      removeOnComplete: expect.any(Object),
      removeOnFail: expect.any(Object),
    });

    await publicateur.fermer();
    expect(file.close).toHaveBeenCalled();
  });

  it("n'envoie pas de mot de passe vide", () => {
    expect(optionsConnexionRedis({ host: 'h', port: 1 })).not.toHaveProperty('password');
  });

  it('ne chiffre la connexion que sur demande, sans désactiver la vérification du certificat', () => {
    expect(optionsConnexionRedis({ host: 'h', port: 1, tls: true })).toHaveProperty('tls', {});
    expect(optionsConnexionRedis({ host: 'h', port: 1, tls: false })).not.toHaveProperty('tls');
  });
});

describe('PublicateurBullMQ — suivi des jobs', () => {
  const file = { getFailed: jest.fn(), getJobState: jest.fn(), remove: jest.fn(), on: jest.fn(), close: jest.fn() };
  let publicateur: PublicateurBullMQ;

  beforeEach(() => {
    QueueMock.mockImplementationOnce(() => file);
    publicateur = new PublicateurBullMQ({ host: 'redis', port: 6379 });
  });

  it('liste les échecs, sans les jobs effacés entre-temps', async () => {
    file.getFailed.mockResolvedValue([{ id: 'evt-1', failedReason: 'refus' }, undefined, { id: 'evt-2' }]);
    await expect(publicateur.echecs('moodle-sync', 100)).resolves.toEqual([
      { id: 'evt-1', motif: 'refus' },
      { id: 'evt-2', motif: '' },
    ]);
    expect(file.getFailed).toHaveBeenCalledWith(0, 99);
  });

  it('retire un job', async () => {
    file.remove.mockResolvedValue(1);
    await publicateur.retirer('moodle-sync', 'evt-1');
    expect(file.remove).toHaveBeenCalledWith('evt-1');
  });

  it.each([
    ['completed', 'TERMINE'],
    ['failed', 'ECHEC'],
    ['unknown', 'INTROUVABLE'],
    ['waiting', 'EN_COURS'],
    ['active', 'EN_COURS'],
    ['delayed', 'EN_COURS'],
  ])('avancement : %s → %s', async (etat, attendu) => {
    file.getJobState.mockResolvedValue(etat);
    await expect(publicateur.avancement('moodle-sync', 'evt-1')).resolves.toBe(attendu);
  });
});

describe('avecDelai', () => {
  afterEach(() => jest.useRealTimers());

  it('rejette une publication qui ne répond pas dans le délai', async () => {
    jest.useFakeTimers();
    const resultat = avecDelai(new Promise<never>(() => undefined), DELAI_PUBLICATION_MS);
    const attente = expect(resultat).rejects.toThrow('Délai de publication dépassé');
    await jest.advanceTimersByTimeAsync(DELAI_PUBLICATION_MS);
    await attente;
  });

  it('renvoie le résultat obtenu à temps', async () => {
    await expect(avecDelai(Promise.resolve(42), 1_000)).resolves.toBe(42);
  });
});
