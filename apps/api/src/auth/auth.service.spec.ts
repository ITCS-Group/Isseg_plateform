import * as bcrypt from 'bcrypt';
import { BCRYPT_ROUNDS as TOURS_SEED } from '../../prisma/seed';
import { AuthService } from './auth.service';
import { BCRYPT_ROUNDS, EMPREINTE_FACTICE } from './mot-de-passe';

jest.mock('bcrypt', () => ({
  ...jest.requireActual('bcrypt'),
  compare: jest.fn(),
}));

const comparer = bcrypt.compare as unknown as jest.Mock;
const HASH = `$2b$12$${'a'.repeat(53)}`;

function compte(champs: Record<string, unknown> = {}) {
  return {
    id: 'u1',
    email: 'a@isseg.test',
    motDePasseHash: HASH,
    estActif: true,
    lockedUntil: null,
    roles: [],
    ...champs,
  };
}

function creer(utilisateur: unknown) {
  const prisma = {
    utilisateur: {
      findUnique: jest.fn().mockResolvedValue(utilisateur),
      update: jest.fn().mockResolvedValue({ loginAttempts: 1 }),
    },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
  return {
    prisma,
    service: new AuthService(prisma as never, {} as never, {} as never, { reconnaitre: () => null } as never),
  };
}

describe('AuthService — durée de réponse indépendante de l’état du compte', () => {
  const identifiants = { email: 'a@isseg.test', motDePasse: 'Mot-de-passe-1' };
  const verrouille = { lockedUntil: new Date(Date.now() + 60_000) };

  beforeEach(() => comparer.mockReset());

  it.each([
    ['inexistant', null, EMPREINTE_FACTICE, false],
    // Bon mot de passe : le refus ne doit rien laisser passer.
    ['désactivé', compte({ estActif: false }), HASH, true],
    ['verrouillé', compte(verrouille), HASH, true],
    ['actif, mauvais mot de passe', compte(), HASH, false],
  ])('login : une comparaison bcrypt, même refus — compte %s', async (_cas, utilisateur, hash, resultat) => {
    comparer.mockResolvedValue(resultat);
    const { service } = creer(utilisateur);
    await expect(service.login(identifiants)).rejects.toThrow('Identifiants invalides');
    expect(comparer.mock.calls).toEqual([[identifiants.motDePasse, hash]]);
  });

  it('ne compte aucun échec de plus sur un compte déjà verrouillé', async () => {
    comparer.mockResolvedValue(false);
    const { service, prisma } = creer(compte(verrouille));
    await expect(service.login(identifiants)).rejects.toThrow();
    expect(prisma.utilisateur.update).not.toHaveBeenCalled();
  });

  it('refuse un compte inexistant même si la comparaison réussissait', async () => {
    comparer.mockResolvedValue(true);
    const { service } = creer(null);
    await expect(service.login(identifiants)).rejects.toThrow('Identifiants invalides');
    await expect(service.validateUser('a@isseg.test', 'x')).resolves.toBeNull();
  });

  it.each([null, compte({ estActif: false })])('validateUser compare aussi avant de refuser', async (utilisateur) => {
    comparer.mockResolvedValue(true);
    const { service } = creer(utilisateur);
    await expect(service.validateUser('a@isseg.test', 'x')).resolves.toBeNull();
    expect(comparer).toHaveBeenCalledTimes(1);
  });

  it('empreinte factice, comptes et seed partagent le même coût', () => {
    expect(bcrypt.getRounds(EMPREINTE_FACTICE)).toBe(BCRYPT_ROUNDS);
    expect(TOURS_SEED).toBe(BCRYPT_ROUNDS);
  });
});
