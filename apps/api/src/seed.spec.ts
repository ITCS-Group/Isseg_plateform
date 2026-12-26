import type { PrismaClient } from '@prisma/client';
import {
  TEST_ROLES,
  AUTH_ONLY_ROLES,
  ROLES_ENTRETIENS,
  TEST_PERMISSIONS,
  FILIERES_TEST,
  FILIERES_ANAQ,
  PIECES_REQUISES_INITIALES,
  DEFAULT_TEST_PASSWORD,
  DEFAULT_TX_TIMEOUT_MS,
  DEFAULT_TX_MAX_WAIT_MS,
  readSeedConfig,
  testEmail,
  main,
} from '../prisma/seed';

/**
 * Tests unitaires purs (aucune connexion DB) sur seed.ts : données RBAC
 * déclarées, lecture de la configuration (SEED_*) et comportement de main()
 * avec un faux client Prisma qui enregistre les appels.
 */

const ADMIN_ENV = {
  ADMIN_EMAIL: 'admin@exemple.test',
  ADMIN_PASSWORD: 'MotDePasseAdminDeTest1!',
  ADMIN_NOM: 'Admin',
  ADMIN_PRENOM: 'Test',
};

type Donnees = Record<string, unknown>;
type ArgsPrisma = { where?: Donnees; data?: Donnees; create?: Donnees; update?: Donnees } | undefined;
type Appel = { model: string; method: string; args: ArgsPrisma };

/**
 * Faux client Prisma : chaque `client.<modele>.<methode>(args)` est
 * enregistré ; les lectures uniques renvoient null (chemin « création »),
 * les écritures renvoient `{ id, ...donnees }`. `$transaction` enregistre
 * ses options puis exécute le callback avec le même faux client.
 */
function creerFauxPrisma() {
  const appels: Appel[] = [];
  const optionsTransactions: unknown[] = [];

  const modele = (model: string) =>
    new Proxy(
      {},
      {
        get: (_cible, method: string) => async (args: ArgsPrisma) => {
          appels.push({ model, method, args });
          if (method === 'findUnique' || method === 'findFirst') return null;
          return { id: `${model}-${appels.length}`, ...(args?.create ?? args?.data ?? {}) };
        },
      },
    );

  const client: object = new Proxy(
    {},
    {
      get: (_cible, prop: string) => {
        if (prop === '$transaction') {
          return async (fn: (tx: unknown) => Promise<unknown>, options?: unknown) => {
            optionsTransactions.push(options);
            return fn(client);
          };
        }
        if (prop === '$disconnect') return async () => undefined;
        if (prop === 'then') return undefined;
        return modele(prop);
      },
    },
  );

  return { client: client as PrismaClient, appels, optionsTransactions };
}

const emailsUtilisateursCrees = (appels: Appel[]) =>
  appels
    .filter((a) => a.model === 'utilisateur' && a.method === 'create')
    .map((a) => String(a.args?.data?.email));

const rolesCrees = (appels: Appel[]) =>
  appels.filter((a) => a.model === 'role' && a.method === 'upsert').map((a) => a.args?.create?.nomRole);

describe('seed.ts — données RBAC Support Informatique', () => {
  it('RESPONSABLE_IT est dans TEST_ROLES (module métier réel désormais)', () => {
    expect(TEST_ROLES.some((r) => r.nomRole === 'RESPONSABLE_IT')).toBe(true);
  });

  it('TECHNICIEN est dans TEST_ROLES', () => {
    expect(TEST_ROLES.some((r) => r.nomRole === 'TECHNICIEN')).toBe(true);
  });

  it('RESPONSABLE_IT ne figure plus dans AUTH_ONLY_ROLES', () => {
    expect(AUTH_ONLY_ROLES.some((r) => r.nomRole === 'RESPONSABLE_IT')).toBe(false);
  });

  it('DIRECTEUR_INNOVATION reste dans AUTH_ONLY_ROLES (aucune route dans ce module)', () => {
    expect(AUTH_ONLY_ROLES.some((r) => r.nomRole === 'DIRECTEUR_INNOVATION')).toBe(true);
  });

  it('MANAGE_SUPPORT_IT est attachée uniquement à RESPONSABLE_IT', () => {
    const perm = TEST_PERMISSIONS.find((p) => p.nomPermission === 'MANAGE_SUPPORT_IT');
    expect(perm?.roles).toEqual(['RESPONSABLE_IT']);
  });

  it('TRAITER_REQUETES_SUPPORT_IT est attachée uniquement à TECHNICIEN', () => {
    const perm = TEST_PERMISSIONS.find((p) => p.nomPermission === 'TRAITER_REQUETES_SUPPORT_IT');
    expect(perm?.roles).toEqual(['TECHNICIEN']);
  });

  it("chaque rôle référencé par une permission existe bien dans TEST_ROLES", () => {
    const roleNames = new Set(TEST_ROLES.map((r) => r.nomRole));
    for (const permission of TEST_PERMISSIONS) {
      for (const roleName of permission.roles) {
        expect(roleNames.has(roleName)).toBe(true);
      }
    }
  });
});

describe('seed.ts — rôles issus des entretiens (B-01)', () => {
  const NOUVEAUX_ROLES = [
    'CHEF_SECTION',
    'SECRETAIRE_DEPARTEMENT',
    'SECRETARIAT_CENTRAL',
    'DAF',
    'CONTROLEUR_FINANCIER',
    'AGENT_COMPTABLE',
    'RESPONSABLE_MARCHES',
    'CHARGE_TRAVAUX',
    'DGA_RECHERCHE',
  ];

  it('déclare exactement les 9 nouveaux rôles', () => {
    expect(ROLES_ENTRETIENS.map((r) => r.nomRole)).toEqual(NOUVEAUX_ROLES);
  });

  it("aucun nouveau rôle ne reçoit de permission (elles viendront avec leurs modules)", () => {
    for (const permission of TEST_PERMISSIONS) {
      for (const roleName of permission.roles) {
        expect(NOUVEAUX_ROLES).not.toContain(roleName);
      }
    }
  });

  it("aucun rôle n'est déclaré deux fois entre les listes", () => {
    const tous = [...TEST_ROLES, ...AUTH_ONLY_ROLES, ...ROLES_ENTRETIENS].map((r) => r.nomRole);
    expect(new Set(tous).size).toBe(tous.length);
    expect(tous).not.toContain('ADMIN');
  });
});

describe('seed.ts — readSeedConfig', () => {
  it('valeurs par défaut hors production', () => {
    expect(readSeedConfig({})).toEqual({
      txOptions: { timeout: DEFAULT_TX_TIMEOUT_MS, maxWait: DEFAULT_TX_MAX_WAIT_MS },
      comptesTest: { enabled: true, emailDomain: 'isseg.local', password: DEFAULT_TEST_PASSWORD },
      referentielAnaq: false,
    });
    expect(DEFAULT_TX_TIMEOUT_MS).toBe(180_000);
    expect(DEFAULT_TX_MAX_WAIT_MS).toBe(30_000);
  });

  it('lit SEED_TX_TIMEOUT_MS et SEED_TX_MAX_WAIT_MS', () => {
    const config = readSeedConfig({ SEED_TX_TIMEOUT_MS: '600000', SEED_TX_MAX_WAIT_MS: '45000' });
    expect(config.txOptions).toEqual({ timeout: 600_000, maxWait: 45_000 });
  });

  it.each(['0', '-5', 'abc', '1.5'])('refuse un délai invalide (%s)', (valeur) => {
    expect(() => readSeedConfig({ SEED_TX_TIMEOUT_MS: valeur })).toThrow(/SEED_TX_TIMEOUT_MS/);
    expect(() => readSeedConfig({ SEED_TX_MAX_WAIT_MS: valeur })).toThrow(/SEED_TX_MAX_WAIT_MS/);
  });

  it('lit SEED_TEST_EMAIL_DOMAIN et refuse un domaine invalide', () => {
    expect(readSeedConfig({ SEED_TEST_EMAIL_DOMAIN: 'Test.Exemple.org' }).comptesTest.emailDomain).toBe(
      'test.exemple.org',
    );
    expect(() => readSeedConfig({ SEED_TEST_EMAIL_DOMAIN: 'pas un domaine' })).toThrow(
      /SEED_TEST_EMAIL_DOMAIN/,
    );
  });

  it('utilise SEED_TEST_PASSWORD quand il est fourni', () => {
    const config = readSeedConfig({ SEED_TEST_PASSWORD: 'AutreMotDePasse9!' });
    expect(config.comptesTest).toMatchObject({ enabled: true, password: 'AutreMotDePasse9!' });
  });

  it('production : SEED_TEST_PASSWORD obligatoire', () => {
    expect(() => readSeedConfig({ NODE_ENV: 'production' })).toThrow(/SEED_TEST_PASSWORD/);
  });

  it('production : refuse le mot de passe de test public par défaut', () => {
    expect(() =>
      readSeedConfig({ NODE_ENV: 'production', SEED_TEST_PASSWORD: DEFAULT_TEST_PASSWORD }),
    ).toThrow(/SEED_TEST_PASSWORD/);
  });

  it('production : accepte un mot de passe de test explicite', () => {
    const config = readSeedConfig({ NODE_ENV: 'production', SEED_TEST_PASSWORD: 'Secret-Fourni-42' });
    expect(config.comptesTest).toMatchObject({ enabled: true, password: 'Secret-Fourni-42' });
  });

  it('SEED_COMPTES_TEST=false désactive les comptes de test, même en production sans mot de passe', () => {
    const config = readSeedConfig({ NODE_ENV: 'production', SEED_COMPTES_TEST: 'false' });
    expect(config.comptesTest.enabled).toBe(false);
    expect(config.comptesTest).not.toHaveProperty('password');
  });

  it('SEED_REFERENTIEL_ANAQ=true active le référentiel ANAQ ; valeur invalide refusée', () => {
    expect(readSeedConfig({ SEED_REFERENTIEL_ANAQ: 'true' }).referentielAnaq).toBe(true);
    expect(readSeedConfig({ SEED_REFERENTIEL_ANAQ: 'false' }).referentielAnaq).toBe(false);
    expect(() => readSeedConfig({ SEED_REFERENTIEL_ANAQ: 'oui' })).toThrow(/SEED_REFERENTIEL_ANAQ/);
    expect(() => readSeedConfig({ SEED_COMPTES_TEST: 'non' })).toThrow(/SEED_COMPTES_TEST/);
  });

  it('testEmail construit {role en minuscules}@{domaine}', () => {
    expect(testEmail('CHEF_SECTION', 'isseg.local')).toBe('chef_section@isseg.local');
  });
});

describe('seed.ts — référentiel des filières', () => {
  it('8 licences ANAQ-L01…L08 et 6 masters ANAQ-M01…M06, codes uniques', () => {
    const codes = FILIERES_ANAQ.map((f) => f.code);
    expect(codes).toEqual([
      ...Array.from({ length: 8 }, (_, i) => `ANAQ-L0${i + 1}`),
      ...Array.from({ length: 6 }, (_, i) => `ANAQ-M0${i + 1}`),
    ]);
  });

  it('les codes ANAQ ne recouvrent pas les filières de test', () => {
    const codesTest = new Set(FILIERES_TEST.map((f) => f.code));
    expect(FILIERES_ANAQ.some((f) => codesTest.has(f.code))).toBe(false);
    expect([...codesTest]).toEqual(['SEDU', 'DID', 'SDL', 'SSOC']);
  });
});

describe('seed.ts — pièces requises initiales (S-03)', () => {
  it('reprend les notes n° 24/017 (inscription) et n° 24/016 (réinscription), codes uniques par type', () => {
    const cles = PIECES_REQUISES_INITIALES.map((p) => `${p.typeDossier}/${p.code}`);
    expect(new Set(cles).size).toBe(cles.length);
    const codes = (type: string) =>
      PIECES_REQUISES_INITIALES.filter((p) => p.typeDossier === type).map((p) => p.code);
    expect(codes('INSCRIPTION')).toEqual([
      'RECU_PARCOURSUP',
      'EXTRAIT_NAISSANCE',
      'DIPLOME_BAC',
      'PHOTOS',
      'ENVELOPPE_A4',
    ]);
    expect(codes('REINSCRIPTION')).toEqual(['BADGE_ANNEE', 'PHOTOS', 'RECU_PARCOURSUP']);
    for (const p of PIECES_REQUISES_INITIALES) {
      expect(p.source).toMatch(p.typeDossier === 'INSCRIPTION' ? /24\/017/ : /24\/016/);
      expect(p.nombreExemplaires).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('seed.ts — main() avec un faux client Prisma', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('applique les délais configurés à chaque $transaction', async () => {
    const { client, optionsTransactions } = creerFauxPrisma();
    await main(client, { ...ADMIN_ENV, SEED_TX_TIMEOUT_MS: '240000', SEED_TX_MAX_WAIT_MS: '20000' });

    expect(optionsTransactions.length).toBeGreaterThanOrEqual(2);
    for (const options of optionsTransactions) {
      expect(options).toEqual({ timeout: 240_000, maxWait: 20_000 });
    }
  });

  it('crée tous les rôles et un compte de test par rôle sur le domaine configuré', async () => {
    const { client, appels } = creerFauxPrisma();
    await main(client, { ...ADMIN_ENV, SEED_TEST_EMAIL_DOMAIN: 'recette.exemple.org' });

    const tousLesRoles = [...TEST_ROLES, ...AUTH_ONLY_ROLES, ...ROLES_ENTRETIENS].map((r) => r.nomRole);
    expect(rolesCrees(appels)).toEqual(expect.arrayContaining(['ADMIN', ...tousLesRoles]));

    const emails = emailsUtilisateursCrees(appels);
    for (const nomRole of tousLesRoles) {
      expect(emails).toContain(`${nomRole.toLowerCase()}@recette.exemple.org`);
    }
    expect(emails.filter((e) => e.endsWith('@isseg.local'))).toEqual([]);
  });

  it('SEED_COMPTES_TEST=false : rôles créés, aucun compte hormis l’admin', async () => {
    const { client, appels } = creerFauxPrisma();
    await main(client, { ...ADMIN_ENV, SEED_COMPTES_TEST: 'false' });

    expect(rolesCrees(appels)).toEqual(expect.arrayContaining(ROLES_ENTRETIENS.map((r) => r.nomRole)));
    expect(emailsUtilisateursCrees(appels)).toEqual([ADMIN_ENV.ADMIN_EMAIL]);
    expect(appels.some((a) => a.model === 'etudiant')).toBe(false);
  });

  it('production sans SEED_TEST_PASSWORD : refuse avant toute écriture', async () => {
    const { client, appels } = creerFauxPrisma();
    await expect(main(client, { ...ADMIN_ENV, NODE_ENV: 'production' })).rejects.toThrow(
      /SEED_TEST_PASSWORD/,
    );
    expect(appels).toEqual([]);
  });

  it('référentiel ANAQ : créé seulement avec SEED_REFERENTIEL_ANAQ=true, sans département', async () => {
    const codesFilieres = (appels: Appel[]) =>
      appels.filter((a) => a.model === 'filiere' && a.method === 'upsert').map((a) => a.args?.create ?? {});

    const sansAnaq = creerFauxPrisma();
    await main(sansAnaq.client, ADMIN_ENV);
    expect(codesFilieres(sansAnaq.appels).map((f) => f.code)).toEqual(['SEDU', 'DID', 'SDL', 'SSOC']);

    const avecAnaq = creerFauxPrisma();
    await main(avecAnaq.client, { ...ADMIN_ENV, SEED_REFERENTIEL_ANAQ: 'true' });
    const anaq = codesFilieres(avecAnaq.appels).filter((f) => String(f.code).startsWith('ANAQ-'));
    expect(anaq).toHaveLength(14);
    for (const f of anaq) {
      expect(f).not.toHaveProperty('departementId');
    }
  });

  it('pièces requises : créées même sans comptes de test, jamais écrasées (update vide)', async () => {
    const { client, appels } = creerFauxPrisma();
    await main(client, { ...ADMIN_ENV, SEED_COMPTES_TEST: 'false' });

    const upserts = appels.filter((a) => a.model === 'pieceRequise' && a.method === 'upsert');
    expect(upserts).toHaveLength(PIECES_REQUISES_INITIALES.length);
    for (const a of upserts) {
      expect(a.args?.update).toEqual({});
    }
  });
});
