import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import { etatPool, type Metriques, relever } from './attente-connexions';
import { dansRequete, identifiantRequete, requeteEnCours } from './contexte-requete';
import { JournalApi } from './journal-api';
import { MesuresHttp } from './mesures-http';
import { lireConfigObservabilite, listerAnomaliesConfigObservabilite } from './observabilite.config';
import { SanteService } from './sante.service';
import type { SondesService } from './sondes.service';
import { suivreRequetes } from './suivi-requetes.middleware';

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('configuration', () => {
  it('journal JSON par défaut en production seulement', () => {
    expect(lireConfigObservabilite({})).toEqual({ format: 'texte', requetes: 'toutes', requeteLenteMs: 2000 });
    expect(lireConfigObservabilite({ NODE_ENV: 'production' }).format).toBe('json');
  });

  it('refuse les valeurs invalides sans les citer', () => {
    const env = { LOG_FORMAT: 'xml', LOG_REQUETES: 'aucune', LOG_REQUETE_LENTE_MS: '1' };
    const anomalies = listerAnomaliesConfigObservabilite(env);
    expect(anomalies).toHaveLength(3);
    expect(anomalies.join()).not.toMatch(/xml|aucune/);
    expect(
      listerAnomaliesConfigObservabilite({ LOG_FORMAT: 'JSON', LOG_REQUETES: 'anomalies', LOG_REQUETE_LENTE_MS: '500' }),
    ).toEqual([]);
  });
});

describe('identifiant de requête', () => {
  it('reprend un identifiant bien formé, remplace les autres', () => {
    expect(identifiantRequete('proxy-12345678')).toBe('proxy-12345678');
    for (const recu of [undefined, 'court', 'a'.repeat(65), 'abc\ninjection-1', ['x'.repeat(10)]]) {
      expect(identifiantRequete(recu)).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it('suit deux requêtes simultanées sans les mélanger', async () => {
    const lire = (id: string) =>
      dansRequete({ id }, async () => {
        await new Promise((r) => setTimeout(r, 5));
        return requeteEnCours();
      });
    await expect(Promise.all([lire('a'), lire('b')])).resolves.toEqual(['a', 'b']);
    expect(requeteEnCours()).toBeUndefined();
  });
});

describe('JournalApi', () => {
  const capturer = (flux: 'stdout' | 'stderr') => {
    const lignes: string[] = [];
    jest.spyOn(process[flux], 'write').mockImplementation((l) => lignes.push(String(l)) > 0);
    return lignes;
  };

  it('JSON : une ligne par message, avec la requête et les champs', () => {
    const lignes = capturer('stdout');
    const journal = new JournalApi('json');
    dansRequete({ id: 'req-1' }, () => {
      journal.log('deux\nlignes', 'Service');
      journal.warn({ message: 'GET /x 200', statut: 200 }, 'HTTP');
    });
    expect(lignes.map((l) => JSON.parse(l))).toEqual([
      expect.objectContaining({ niveau: 'info', contexte: 'Service', requete: 'req-1', message: 'deux\nlignes' }),
      expect.objectContaining({ niveau: 'warn', contexte: 'HTTP', message: 'GET /x 200', statut: 200 }),
    ]);
    expect(lignes.every((l) => l.trim().split('\n').length === 1)).toBe(true);
  });

  it('JSON : la pile est écrite avec le même identifiant, un objet circulaire ne casse rien', () => {
    const lignes = capturer('stderr');
    const journal = new JournalApi('json');
    dansRequete({ id: 'req-2' }, () => journal.error('panne', 'Error: x\n    at y', 'Service'));
    const circulaire: Record<string, unknown> = {};
    circulaire.soi = circulaire;
    journal.error(circulaire, undefined, 'Service');
    const json = lignes.map((l) => JSON.parse(l));
    expect(json[1]).toMatchObject({ requete: 'req-2', pile: expect.stringContaining('at y') });
    expect(json[2].niveau).toBe('error');
  });

  it('texte : ajoute la requête à la fin du message', () => {
    const lignes = capturer('stdout');
    dansRequete({ id: 'req-3' }, () => new JournalApi('texte').log({ message: 'GET /x', statut: 200 }, 'HTTP'));
    expect(lignes[0]).toContain('GET /x [requête req-3]');
  });
});

describe('MesuresHttp', () => {
  const requete = { route: 'GET /a', statut: 200, dureeMs: 20, interrompue: false };

  it('calcule erreurs et centiles, par route et au total', () => {
    const mesures = new MesuresHttp();
    for (let i = 0; i < 95; i++) mesures.enregistrer(requete);
    for (let i = 0; i < 4; i++) mesures.enregistrer({ route: 'GET /b', statut: 503, dureeMs: 900, interrompue: false });
    mesures.enregistrer({ route: 'GET /b', statut: 499, dureeMs: 60_000, interrompue: true });
    const bilan = mesures.lire();
    expect(bilan).toMatchObject({ requetes: 100, erreurs5xx: 4, erreurs4xx: 0, interrompues: 1 });
    expect([bilan.p50Ms, bilan.p95Ms, bilan.p99Ms]).toEqual([25, 25, 1000]);
    expect(bilan.routes.map((r) => r.route)).toEqual(['GET /b', 'GET /a']);
  });

  it('oublie les minutes hors de la fenêtre', () => {
    jest.useFakeTimers();
    const mesures = new MesuresHttp();
    mesures.enregistrer(requete);
    jest.advanceTimersByTime(4 * 60_000);
    expect(mesures.lire().requetes).toBe(1);
    jest.advanceTimersByTime(60_000);
    expect(mesures.lire()).toMatchObject({ requetes: 0, p95Ms: 0, dureeMoyenneMs: 0 });
  });
});

describe('suivreRequetes', () => {
  function requeter(config: object, req: object, statut: number, fin: 'finish' | 'close' = 'finish') {
    const lignes: { niveau: string; ligne: Record<string, unknown>; requete?: string }[] = [];
    for (const niveau of ['log', 'warn'] as const) {
      jest
        .spyOn(Logger.prototype, niveau)
        .mockImplementation((...[ligne]: unknown[]) => {
          lignes.push({ niveau, ligne: ligne as Record<string, unknown>, requete: requeteEnCours() });
        });
    }
    const mesures = new MesuresHttp();
    const res = Object.assign(new EventEmitter(), { statusCode: statut, setHeader: jest.fn() });
    let vue: string | undefined;
    suivreRequetes({ format: 'json', requetes: 'toutes', requeteLenteMs: 1000, ...config } as never, mesures)(
      { method: 'GET', headers: {}, ...req } as never,
      res as never,
      () => (vue = requeteEnCours()),
    );
    res.emit(fin);
    res.emit('close');
    return { lignes, mesures, res, vue };
  }
  const route = { path: '/api/v1/etudiants/:matricule' };

  it('écrit le motif de la route, jamais l’URL, avec l’identifiant renvoyé au client', () => {
    const { lignes, res, vue, mesures } = requeter(
      {},
      { url: '/api/v1/etudiants/SECRET-1?nom=Diallo', route, user: { id: 'u1', email: 'x@isseg.test' } },
      200,
    );
    expect(lignes).toHaveLength(1);
    expect(lignes[0].ligne).toMatchObject({ route: route.path, statut: 200, utilisateurId: 'u1' });
    expect(JSON.stringify(lignes)).not.toMatch(/SECRET|Diallo|isseg\.test/);
    expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', vue);
    expect(lignes[0].requete).toBe(vue);
    expect(mesures.lire().requetes).toBe(1);
  });

  it('anomalies : tait un 200, signale un 500 ; une route inconnue garde un seul nom', () => {
    expect(requeter({ requetes: 'anomalies' }, { route }, 200).lignes).toHaveLength(0);
    const { lignes } = requeter({ requetes: 'anomalies' }, { url: '/au-hasard-42' }, 500);
    expect(lignes[0]).toMatchObject({ niveau: 'warn', ligne: { route: 'inconnue' } });
  });

  it('connexion fermée par le client : 499, comptée à part', () => {
    const { lignes, mesures } = requeter({}, { route }, 200, 'close');
    expect(lignes[0].ligne.statut).toBe(499);
    expect(mesures.lire()).toMatchObject({ interrompues: 1, erreurs4xx: 0 });
  });

  it('ne suit pas les sondes de santé', () => {
    const { lignes, mesures } = requeter({}, { route: { path: '/api/v1/health/live' } }, 200);
    expect(lignes).toHaveLength(0);
    expect(mesures.lire().requetes).toBe(0);
  });
});

describe('etatPool', () => {
  const metriques = (tranches: number[], somme: number) =>
    ({
      counters: [],
      gauges: [
        { key: 'prisma_pool_connections_busy', value: 3 },
        { key: 'prisma_client_queries_wait', value: 2 },
      ],
      histograms: [
        {
          key: 'prisma_client_queries_wait_histogram_ms',
          value: {
            buckets: [0, 1, 5, 10, 50].map((b, i) => [b, tranches[i]]),
            sum: somme,
            count: tranches.reduce((a, b) => a + b, 0),
          },
        },
      ],
    }) as unknown as Metriques;

  it('ne retient que l’attente depuis le relevé de référence', () => {
    const reference = relever(metriques([1000, 0, 0, 0, 0], 100));
    const etat = etatPool(metriques([1010, 0, 0, 10, 0], 300), reference);
    expect(etat).toMatchObject({ occupees: 3, enAttente: 2, attente: { requetes: 20, moyenneMs: 10, p95Ms: 10 } });
  });

  it('supporte l’absence de mesure', () => {
    const vide = { counters: [], gauges: [], histograms: [] } as unknown as Metriques;
    expect(etatPool(vide, relever(vide))).toMatchObject({ ouvertes: 0, attente: { requetes: 0, p95Ms: 0 } });
  });
});

describe('SanteService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });
  const creer = (sondes: Partial<Record<keyof SondesService, unknown>> = {}) => {
    const faux = {
      redisUtilise: true,
      relaisActif: true,
      postgresql: jest.fn().mockResolvedValue(1),
      redis: jest.fn().mockResolvedValue({}),
      consommateurs: jest.fn().mockResolvedValue(2),
      ...sondes,
    };
    return { faux, sante: new SanteService(faux as never) };
  };
  const echec = () => jest.fn().mockRejectedValue(new Error('mot-de-passe@hote:5432'));

  it('tout répond', async () => {
    await expect(creer().sante.lire()).resolves.toEqual({
      statut: 'ok',
      composants: { postgresql: 'ok', redis: 'ok', worker: 'ok' },
    });
  });

  it.each([
    ['PostgreSQL en panne', { postgresql: echec() }, 'indisponible', { postgresql: 'indisponible' }],
    ['Redis en panne', { redis: echec() }, 'degrade', { redis: 'indisponible', worker: 'inconnu' }],
    ['aucun worker', { consommateurs: jest.fn().mockResolvedValue(0) }, 'degrade', { worker: 'indisponible' }],
    ['worker invisible', { consommateurs: jest.fn().mockResolvedValue(null) }, 'ok', { worker: 'inconnu' }],
    ['Redis inutilisé', { redisUtilise: false, redis: echec() }, 'ok', { redis: 'inactif', worker: 'inactif' }],
    ['relais éteint', { relaisActif: false, consommateurs: echec() }, 'ok', { redis: 'ok', worker: 'inactif' }],
  ])('%s', async (_cas, sondes, statut, composants) => {
    const etat = await creer(sondes).sante.lire();
    expect(etat.statut).toBe(statut);
    expect(etat.composants).toMatchObject(composants);
    expect(JSON.stringify(etat)).not.toContain('hote');
  });

  it('sert la même réponse pendant 5 s, y compris à des appels simultanés', async () => {
    jest.useFakeTimers();
    const { sante, faux } = creer();
    await Promise.all([sante.lire(), sante.lire(), sante.lire()]);
    expect(faux.postgresql).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(5_000);
    await sante.lire();
    expect(faux.postgresql).toHaveBeenCalledTimes(2);
  });

  it('base saturée : « lent » sans 503, puis indisponible après 30 s ; une seule sonde à la fois', async () => {
    jest.useFakeTimers();
    const { sante, faux } = creer({ postgresql: jest.fn(() => new Promise(() => undefined)) });
    const attendre = async () => {
      const etat = sante.lire();
      await jest.advanceTimersByTimeAsync(5_000);
      return (await etat).composants.postgresql;
    };
    expect(await attendre()).toBe('lent');
    await jest.advanceTimersByTimeAsync(30_000);
    expect(await attendre()).toBe('indisponible');
    expect(faux.postgresql).toHaveBeenCalledTimes(1);
  });
});
