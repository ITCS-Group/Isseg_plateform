import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { appareilsDeTest } from '../../test/appareils-de-test';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuthService } from './auth.service';

/**
 * Vérifie, pour chacun des 11 rôles "auth-only" (documentés dans CLAUDE.md,
 * sans module métier implémenté), qu'un login réel produit un JWT contenant
 * le bon rôle et que getProfile() (utilisé par GET /auth/me) confirme ce
 * même rôle — le côté "authentification opérationnelle" du chantier,
 * indépendamment de toute route métier.
 */
const AUTH_ONLY_ROLES = [
  'SUPER_ADMIN',
  'COMPTABLE',
  'RH',
  'DIRECTEUR_GENERAL',
  'DIRECTEUR_INNOVATION',
  'RESPONSABLE_PUBLICATIONS',
  'RESPONSABLE_IT',
  'ETUDIANT',
  'PARENT',
  'BIBLIOTHECAIRE',
  'RESPONSABLE_NUMERISATION',
];

const TEST_PASSWORD = 'ChangeMe123!';
const JWT_TEST_CONFIG = {
  jwt: {
    secret: 'integration-test-access-secret',
    expiresIn: '15m',
    refreshSecret: 'integration-test-refresh-secret',
    refreshExpiresIn: '7d',
  },
};

let prisma: PrismaClient;
let authService: AuthService;
let jwtService: JwtService;

function emailFor(role: string): string {
  return `${role.toLowerCase()}@isseg-test.local`;
}

/** Calculée une fois : au coût actuel, aucune connexion de test ne la recalcule. */
let empreinteDeTest: string;

async function makeUserWithRole(role: string, motDePasseHash = empreinteDeTest) {
  const roleRow = await prisma.role.upsert({
    where: { nomRole: role },
    update: {},
    create: { nomRole: role },
  });
  const user = await prisma.utilisateur.create({
    data: {
      nom: 'Test',
      prenom: role,
      email: emailFor(role),
      motDePasseHash,
      estActif: true,
    },
  });
  await prisma.utilisateurRole.create({
    data: { utilisateurId: user.id, roleId: roleRow.id },
  });
  return user;
}

beforeAll(async () => {
  empreinteDeTest = await bcrypt.hash(TEST_PASSWORD, 12);
  prisma = createTestPrisma(); // garde-fou : refuse si != isseg_test
  jwtService = new JwtService({});
  const configService = new ConfigService(JWT_TEST_CONFIG);
  authService = new AuthService(prisma as never, jwtService, configService, appareilsDeTest(configService));
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('AuthService — login() + getProfile() pour les 11 rôles auth-only', () => {
  describe.each(AUTH_ONLY_ROLES)('rôle %s', (role) => {
    it('login réel produit un access token dont le payload JWT contient le bon rôle', async () => {
      await makeUserWithRole(role);

      const tokens = await authService.login({
        email: emailFor(role),
        motDePasse: TEST_PASSWORD,
      });

      expect(typeof tokens.accessToken).toBe('string');

      const decoded = await jwtService.verifyAsync<{ sub: string; roles: string[] }>(
        tokens.accessToken,
        { secret: JWT_TEST_CONFIG.jwt.secret },
      );

      expect(decoded.roles).toEqual([role]);
    });

    it('getProfile() (utilisé par GET /auth/me) retourne le bon rôle', async () => {
      const user = await makeUserWithRole(role);

      const profile = await authService.getProfile(user.id);

      expect(profile.roles).toEqual([role]);
      expect(profile.email).toBe(emailFor(role));
    });
  });
});

describe('AuthService — empreinte de mot de passe plus faible que le coût actuel', () => {
  const lire = (id: string) =>
    prisma.utilisateur.findUniqueOrThrow({ where: { id } }).then((u) => u.motDePasseHash);

  it('la recalcule à la première connexion réussie, sans changer le mot de passe', async () => {
    const user = await makeUserWithRole('PARENT', await bcrypt.hash(TEST_PASSWORD, 10));
    const identifiants = { email: user.email, motDePasse: TEST_PASSWORD };

    const { refreshToken } = await authService.login(identifiants);
    const renforcee = await lire(user.id);
    expect(bcrypt.getRounds(renforcee)).toBe(12);
    await expect(bcrypt.compare(TEST_PASSWORD, renforcee)).resolves.toBe(true);

    await authService.login(identifiants);
    await expect(lire(user.id)).resolves.toBe(renforcee);
    await expect(authService.refresh({ refreshToken })).resolves.toBeDefined();
  });

  it('ne la touche pas après un échec', async () => {
    const user = await makeUserWithRole('PARENT');
    await expect(
      authService.login({ email: user.email, motDePasse: 'Mauvais-1' }),
    ).rejects.toThrow('Identifiants invalides');
    await expect(lire(user.id)).resolves.toBe(user.motDePasseHash);
  });
});

/**
 * Non-régression : deux émissions de refresh token pour le même utilisateur
 * dans la même seconde doivent produire deux jetons distincts.
 *
 * Sans `jti`, le payload se réduisait à { sub, type } et seuls `iat`/`exp`
 * variaient, à la seconde près. Deux émissions dans la même seconde donnaient
 * un JWT identique au bit près, donc le même SHA-256, qui violait la contrainte
 * d'unicité sur RefreshToken.tokenHash — l'utilisateur recevait une erreur 500.
 *
 * Ces tests s'exécutent nécessairement en moins d'une seconde : la fenêtre de
 * collision est donc bien celle qu'ils reproduisent, sans temporisation
 * artificielle. Ils s'appuient sur la signature JWT réelle, seul endroit où la
 * collision peut se manifester : un test unitaire à `JwtService` mocké ne
 * prouverait rien.
 */
describe('AuthService — verrouillage et appareil connu (P1.3)', () => {
  const lire = (id: string) => prisma.utilisateur.findUniqueOrThrow({ where: { id } });
  let user: Awaited<ReturnType<typeof makeUserWithRole>>;
  let bon: { email: string; motDePasse: string };
  let mauvais: { email: string; motDePasse: string };
  let appareil: string | undefined;

  const refuse = (dto: typeof bon, jeton?: string) =>
    expect(authService.login(dto, jeton)).rejects.toThrow('Identifiants invalides');

  beforeEach(async () => {
    user = await makeUserWithRole('ETUDIANT');
    bon = { email: user.email, motDePasse: TEST_PASSWORD };
    mauvais = { ...bon, motDePasse: 'Mauvais-1' };
    appareil = (await authService.login(bon)).jetonAppareil;
    // Un tiers verrouille le compte.
    for (let i = 0; i < 5; i++) await refuse(mauvais);
  });

  it('le titulaire entre depuis son appareil ; le verrou reste entier pour les autres', async () => {
    const avant = await lire(user.id);
    expect(avant.lockedUntil).not.toBeNull();
    await refuse(bon);

    const { accessToken, jetonAppareil } = await authService.login(bon, appareil);
    expect(accessToken).toEqual(expect.any(String));
    expect(jwtService.decode(jetonAppareil as string).jti).toBe(jwtService.decode(appareil as string).jti);

    const apres = await lire(user.id);
    expect(apres.lockedUntil).toEqual(avant.lockedUntil);
    expect(apres.loginAttempts).toBe(5);
    await refuse(bon);
    const journal = await prisma.auditLog.findFirst({
      where: { utilisateurId: user.id, action: 'LOGIN_SUCCESS' },
      orderBy: { createdAt: 'desc' },
    });
    expect(journal?.details).toMatchObject({ compteVerrouille: true, appareilConnu: true });
  });

  it('un appareil connu n’a que cinq essais pendant le verrouillage', async () => {
    for (let i = 0; i < 5; i++) await refuse(mauvais, appareil);
    await refuse(bon, appareil);
    expect((await lire(user.id)).loginAttempts).toBe(5);
  });

  it('mot de passe changé, compte désactivé, jeton d’un autre compte ou refresh token : refusés', async () => {
    const autre = await makeUserWithRole('PARENT');
    const { jetonAppareil, refreshToken } = await authService.login({ email: autre.email, motDePasse: TEST_PASSWORD });
    await refuse(bon, jetonAppareil);
    await refuse({ email: user.email, motDePasse: TEST_PASSWORD }, refreshToken);

    await prisma.utilisateur.update({ where: { id: user.id }, data: { estActif: false } });
    await refuse(bon, appareil);
    await prisma.utilisateur.update({
      where: { id: user.id },
      data: { estActif: true, motDePasseHash: await bcrypt.hash(TEST_PASSWORD, 12) },
    });
    await refuse(bon, appareil);
  });

  it('un jeton d’appareil ne renouvelle aucune session', async () => {
    await expect(authService.refresh({ refreshToken: appareil as string })).rejects.toThrow();
  });

  it('hors verrouillage, un appareil connu compte ses échecs comme les autres', async () => {
    await prisma.utilisateur.update({ where: { id: user.id }, data: { loginAttempts: 0, lockedUntil: null } });
    for (let i = 0; i < 5; i++) await refuse(mauvais, appareil);
    expect((await lire(user.id)).lockedUntil).not.toBeNull();
    await refuse(bon, appareil);
  });
});

describe('AuthService — unicité des refresh tokens émis dans la même seconde', () => {
  const ROLE = 'ETUDIANT';

  it('deux login() successifs produisent deux refresh tokens distincts et tous deux exploitables', async () => {
    await makeUserWithRole(ROLE);
    const credentials = { email: emailFor(ROLE), motDePasse: TEST_PASSWORD };

    // Heure figée : deux vérifications bcrypt peuvent franchir une seconde.
    const heure = jest.spyOn(Date, 'now').mockReturnValue(Date.now());
    const premier = await authService.login(credentials);
    const second = await authService.login(credentials);
    heure.mockRestore();

    // Même seconde : c'est la condition même de l'ancienne collision.
    const iatPremier = (await jwtService.verifyAsync<{ iat: number; jti?: string }>(
      premier.refreshToken,
      { secret: JWT_TEST_CONFIG.jwt.refreshSecret },
    ));
    const iatSecond = await jwtService.verifyAsync<{ iat: number; jti?: string }>(
      second.refreshToken,
      { secret: JWT_TEST_CONFIG.jwt.refreshSecret },
    );
    expect(iatSecond.iat).toBe(iatPremier.iat);

    // Les jetons diffèrent, et c'est bien le jti qui les distingue.
    expect(second.refreshToken).not.toBe(premier.refreshToken);
    expect(iatPremier.jti).toEqual(expect.any(String));
    expect(iatSecond.jti).not.toBe(iatPremier.jti);

    // Deux lignes distinctes en base, aucune violation d'unicité.
    const stockes = await prisma.refreshToken.findMany({ where: { isRevoked: false } });
    expect(stockes).toHaveLength(2);

    // Chacun reste utilisable indépendamment de l'autre.
    await expect(authService.refresh({ refreshToken: premier.refreshToken })).resolves.toEqual(
      expect.objectContaining({ accessToken: expect.any(String) }),
    );
    await expect(authService.refresh({ refreshToken: second.refreshToken })).resolves.toEqual(
      expect.objectContaining({ accessToken: expect.any(String) }),
    );
  });

  it('refresh() immédiatement après login() ne viole plus la contrainte d\'unicité', async () => {
    await makeUserWithRole(ROLE);

    const tokens = await authService.login({
      email: emailFor(ROLE),
      motDePasse: TEST_PASSWORD,
    });

    // C'était le scénario qui produisait une erreur 500 en production.
    const rafraichis = await authService.refresh({ refreshToken: tokens.refreshToken });

    expect(rafraichis.refreshToken).not.toBe(tokens.refreshToken);

    // La rotation reste inchangée : l'ancien jeton est révoqué, le nouveau actif.
    const actifs = await prisma.refreshToken.findMany({ where: { isRevoked: false } });
    expect(actifs).toHaveLength(1);
    const revoques = await prisma.refreshToken.findMany({ where: { isRevoked: true } });
    expect(revoques).toHaveLength(1);

    // Et l'ancien jeton n'est plus rejouable dès que son successeur a servi.
    await authService.refresh({ refreshToken: rafraichis.refreshToken });
    await expect(authService.refresh({ refreshToken: tokens.refreshToken })).rejects.toThrow();
  });

  it('un refresh token sans jti (émis avant le correctif) reste accepté', async () => {
    const user = await makeUserWithRole(ROLE);

    // Jeton à l'ancien format : { sub, type } sans jti.
    const ancienToken = await jwtService.signAsync(
      { sub: user.id, type: 'refresh' },
      {
        secret: JWT_TEST_CONFIG.jwt.refreshSecret,
        expiresIn: JWT_TEST_CONFIG.jwt.refreshExpiresIn,
      },
    );
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    await prisma.refreshToken.create({
      data: {
        tokenHash: createHash('sha256').update(ancienToken).digest('hex'),
        utilisateurId: user.id,
        expiresAt,
        isRevoked: false,
      },
    });

    // Les sessions ouvertes avant le déploiement ne doivent pas tomber.
    await expect(authService.refresh({ refreshToken: ancienToken })).resolves.toEqual(
      expect.objectContaining({ accessToken: expect.any(String) }),
    );
  });
});

describe('AuthService — renouvellement sur réseau instable (P1.3)', () => {
  const ROLE = 'ETUDIANT';
  let userId: string;

  beforeEach(async () => {
    userId = (await makeUserWithRole(ROLE)).id;
  });

  const connecter = async () =>
    (await authService.login({ email: emailFor(ROLE), motDePasse: TEST_PASSWORD })).refreshToken;
  const renouveler = async (refreshToken: string) => (await authService.refresh({ refreshToken })).refreshToken;
  const refuse = (refreshToken: string) =>
    expect(authService.refresh({ refreshToken })).rejects.toThrow('Token de rafraîchissement invalide');
  const actifs = () => prisma.refreshToken.count({ where: { utilisateurId: userId, isRevoked: false } });
  /** Recule la date de remplacement, comme si le temps avait passé. */
  const vieillir = async (refreshToken: string, secondes: number) => {
    const tokenHash = createHash('sha256').update(refreshToken).digest('hex');
    const { remplaceLe } = await prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash } });
    await prisma.refreshToken.update({
      where: { tokenHash },
      data: { remplaceLe: new Date((remplaceLe as Date).getTime() - secondes * 1000) },
    });
  };

  it('réponse perdue : le même successeur est livré à nouveau, l’ancien jeton reste révoqué', async () => {
    const t0 = await connecter();
    const t1 = await renouveler(t0); // réponse supposée perdue
    // Au moins une seconde plus tard : le jeton livré ne dépend pas de l'heure.
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    expect(await renouveler(t0)).toBe(t1);

    expect(await actifs()).toBe(1);
    const stocke = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: createHash('sha256').update(t0).digest('hex') },
    });
    expect(stocke.isRevoked).toBe(true);
    const journaux = await prisma.auditLog.findMany({ where: { utilisateurId: userId, action: 'TOKEN_REFRESHED' } });
    expect(journaux.filter((j) => (j.details as { reprise?: boolean }).reprise)).toHaveLength(1);
    // Le successeur fonctionne normalement.
    expect(await renouveler(t1)).not.toBe(t1);
  });

  it('huit renouvellements simultanés : un seul successeur, livré à tous', async () => {
    const t0 = await connecter();
    const recus = await Promise.all(Array.from({ length: 8 }, () => renouveler(t0)));
    expect(new Set(recus).size).toBe(1);
    expect(await actifs()).toBe(1);
  });

  it('successeur déjà utilisé : ancien jeton refusé, session conservée dans le délai', async () => {
    const t0 = await connecter();
    const t2 = await renouveler(await renouveler(t0));
    await refuse(t0);
    expect(await renouveler(t2)).toEqual(expect.any(String));
  });

  it('une déconnexion n’est jamais annulée par une reprise', async () => {
    const t0 = await connecter();
    const t1 = await renouveler(t0);
    await authService.logout(userId);
    await refuse(t0);
    await refuse(t1);
    expect(await actifs()).toBe(0);
  });

  it('compte désactivé : aucune reprise', async () => {
    const t0 = await connecter();
    await renouveler(t0);
    await prisma.utilisateur.update({ where: { id: userId }, data: { estActif: false } });
    await refuse(t0);
  });

  it('réutilisation après le délai : toute la session est révoquée et auditée, pas les autres', async () => {
    const autreAppareil = await connecter();
    const t0 = await connecter();
    const t2 = await renouveler(await renouveler(t0));
    await vieillir(t0, 61);

    await refuse(t0);
    await refuse(t2);
    expect(await prisma.auditLog.count({ where: { utilisateurId: userId, action: 'TOKEN_REVOKED' } })).toBe(1);
    expect(await renouveler(autreAppareil)).toEqual(expect.any(String));
  });

  it('session ouverte avant la migration : la réutilisation est détectée aussi', async () => {
    const t0 = await connecter();
    await prisma.refreshToken.updateMany({ data: { familleId: null } });
    const t1 = await renouveler(t0);
    await vieillir(t0, 61);
    await refuse(t0);
    await refuse(t1);
  });

  it('reprise désactivée : ancien jeton refusé, sans perdre la session', async () => {
    const strict = new AuthService(
      prisma as never,
      jwtService,
      new ConfigService({ jwt: { ...JWT_TEST_CONFIG.jwt, refreshRepriseS: 0 } }),
      appareilsDeTest(new ConfigService(JWT_TEST_CONFIG)),
    );
    const t0 = await connecter();
    const { refreshToken: t1 } = await strict.refresh({ refreshToken: t0 });
    await expect(strict.refresh({ refreshToken: t0 })).rejects.toThrow();
    await expect(strict.refresh({ refreshToken: t1 })).resolves.toBeDefined();
  });
});
