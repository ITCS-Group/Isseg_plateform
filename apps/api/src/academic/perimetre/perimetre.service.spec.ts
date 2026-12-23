import { Logger } from '@nestjs/common';
import { aUnRoleAPerimetre, PerimetreService, ROLES_A_PERIMETRE } from './perimetre.service';

interface PrismaMock {
  personnel: { findUnique: jest.Mock };
  sectionAcademique: { findMany: jest.Mock };
  filiere: { findMany: jest.Mock };
}

const SANS_RESTRICTION = ['ADMIN', 'DGA_ETUDES', 'DIRECTEUR_GENERAL'] as const;

/** Fiche du personnel simulée (rattachements lus par le service). */
function fiche(overrides: Record<string, unknown> = {}) {
  return {
    actif: true,
    departementId: null,
    departementDirige: null,
    sectionsDirigees: [],
    ...overrides,
  };
}

describe('PerimetreService', () => {
  let prisma: PrismaMock;
  let service: PerimetreService;
  let avertissement: jest.SpyInstance;

  beforeEach(() => {
    prisma = {
      personnel: { findUnique: jest.fn().mockResolvedValue(null) },
      sectionAcademique: { findMany: jest.fn().mockResolvedValue([]) },
      filiere: { findMany: jest.fn().mockResolvedValue([]) },
    };
    service = new PerimetreService(prisma as never);
    avertissement = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => avertissement.mockRestore());

  it('rôles à périmètre : CHEF_DEPARTEMENT, CHEF_SECTION, SECRETAIRE_DEPARTEMENT', () => {
    expect([...ROLES_A_PERIMETRE]).toEqual([
      'CHEF_DEPARTEMENT',
      'CHEF_SECTION',
      'SECRETAIRE_DEPARTEMENT',
    ]);
    expect(aUnRoleAPerimetre(['ENSEIGNANT', 'CHEF_SECTION'])).toBe(true);
    expect(aUnRoleAPerimetre(['ENSEIGNANT', 'ADMIN'])).toBe(false);
  });

  // ── Rôles sans restriction ────────────────────────────────────────────────

  it.each(SANS_RESTRICTION)('%s : null (tout), sans aucune requête', async (role) => {
    await expect(service.pour({ id: 'u-1', roles: [role] }, SANS_RESTRICTION)).resolves.toBeNull();
    expect(prisma.personnel.findUnique).not.toHaveBeenCalled();
  });

  it('un rôle sans restriction cumulé avec un rôle à périmètre : tout (union)', async () => {
    const perimetre = await service.pour(
      { id: 'u-1', roles: ['CHEF_DEPARTEMENT', 'DGA_ETUDES'] },
      SANS_RESTRICTION,
    );
    expect(perimetre).toBeNull();
  });

  it('la liste des rôles sans restriction dépend de la route : un rôle absent de la liste ne donne rien', async () => {
    // SCOLARITE lit tout sur les référentiels, mais pas sur une route qui ne la cite pas.
    const perimetre = await service.pour({ id: 'u-1', roles: ['SCOLARITE'] }, ['ADMIN']);
    expect(perimetre).toEqual({ departementIds: [], sectionIds: [], filiereIds: [] });
    expect(prisma.personnel.findUnique).not.toHaveBeenCalled();
    expect(avertissement).not.toHaveBeenCalled();
  });

  // ── Chaque rôle à périmètre ───────────────────────────────────────────────

  it('CHEF_DEPARTEMENT : le département dirigé, toutes ses sections et ses filières', async () => {
    prisma.personnel.findUnique.mockResolvedValue(fiche({ departementDirige: { id: 'dep-1' } }));
    prisma.sectionAcademique.findMany.mockResolvedValue([{ id: 'sec-1' }, { id: 'sec-2' }]);
    prisma.filiere.findMany.mockResolvedValue([{ id: 'fil-1' }, { id: 'fil-2' }]);

    const perimetre = await service.pour(
      { id: 'chef-1', roles: ['CHEF_DEPARTEMENT'] },
      SANS_RESTRICTION,
    );

    expect(perimetre).toEqual({
      departementIds: ['dep-1'],
      sectionIds: ['sec-1', 'sec-2'],
      filiereIds: ['fil-1', 'fil-2'],
    });
    expect(prisma.personnel.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'chef-1' } }),
    );
    // Sections du département : actives ou non (historique consultable).
    expect(prisma.sectionAcademique.findMany).toHaveBeenCalledWith({
      where: { departementId: { in: ['dep-1'] } },
      select: { id: true },
    });
    // Filières : rattachées au département ou à l'une de ses sections.
    expect(prisma.filiere.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { departementId: { in: ['dep-1'] } },
          { sectionId: { in: ['sec-1', 'sec-2'] } },
        ],
      },
      select: { id: true },
    });
    expect(avertissement).not.toHaveBeenCalled();
  });

  it('CHEF_SECTION : ses sections actives et leurs filières, sans le département entier', async () => {
    prisma.personnel.findUnique.mockResolvedValue(
      fiche({ departementId: 'dep-9', sectionsDirigees: [{ id: 'sec-3' }] }),
    );
    prisma.filiere.findMany.mockResolvedValue([{ id: 'fil-3' }]);

    const perimetre = await service.pour({ id: 'cs-1', roles: ['CHEF_SECTION'] }, SANS_RESTRICTION);

    expect(perimetre).toEqual({ departementIds: [], sectionIds: ['sec-3'], filiereIds: ['fil-3'] });
    // Seules les sections actives donnent un périmètre au chef de section.
    const select = prisma.personnel.findUnique.mock.calls[0][0].select;
    expect(select.sectionsDirigees).toEqual({ where: { actif: true }, select: { id: true } });
    expect(prisma.sectionAcademique.findMany).not.toHaveBeenCalled();
  });

  it('SECRETAIRE_DEPARTEMENT (hypothèse V1) : le département de rattachement de sa fiche', async () => {
    prisma.personnel.findUnique.mockResolvedValue(fiche({ departementId: 'dep-2' }));
    prisma.sectionAcademique.findMany.mockResolvedValue([{ id: 'sec-4' }]);
    prisma.filiere.findMany.mockResolvedValue([{ id: 'fil-4' }]);

    const perimetre = await service.pour(
      { id: 'sd-1', roles: ['SECRETAIRE_DEPARTEMENT'] },
      SANS_RESTRICTION,
    );

    expect(perimetre).toEqual({
      departementIds: ['dep-2'],
      sectionIds: ['sec-4'],
      filiereIds: ['fil-4'],
    });
  });

  // ── Cumul de rôles ────────────────────────────────────────────────────────

  it('cumul CHEF_DEPARTEMENT + CHEF_SECTION : union sans doublon', async () => {
    prisma.personnel.findUnique.mockResolvedValue(
      fiche({ departementDirige: { id: 'dep-1' }, sectionsDirigees: [{ id: 'sec-1' }, { id: 'sec-9' }] }),
    );
    prisma.sectionAcademique.findMany.mockResolvedValue([{ id: 'sec-1' }, { id: 'sec-2' }]);
    prisma.filiere.findMany.mockResolvedValue([{ id: 'fil-1' }]);

    const perimetre = await service.pour(
      { id: 'u-1', roles: ['CHEF_DEPARTEMENT', 'CHEF_SECTION', 'ENSEIGNANT'] },
      SANS_RESTRICTION,
    );

    expect(perimetre?.departementIds).toEqual(['dep-1']);
    expect([...(perimetre?.sectionIds ?? [])].sort()).toEqual(['sec-1', 'sec-2', 'sec-9']);
    expect(prisma.personnel.findUnique).toHaveBeenCalledTimes(1);
  });

  it('cumul : un rôle rattaché et un autre sans rattachement → périmètre du premier, avertissement pour le second', async () => {
    prisma.personnel.findUnique.mockResolvedValue(fiche({ departementDirige: { id: 'dep-1' } }));
    prisma.filiere.findMany.mockResolvedValue([]);

    const perimetre = await service.pour(
      { id: 'u-1', roles: ['CHEF_DEPARTEMENT', 'CHEF_SECTION'] },
      SANS_RESTRICTION,
    );

    expect(perimetre?.departementIds).toEqual(['dep-1']);
    expect(avertissement).toHaveBeenCalledTimes(1);
    expect(avertissement.mock.calls[0][0]).toContain('CHEF_SECTION');
  });

  // ── Chef sans rattachement : jamais de repli sur « tout » ─────────────────

  it('CHEF_DEPARTEMENT sans département dirigé : périmètre vide et avertissement', async () => {
    prisma.personnel.findUnique.mockResolvedValue(fiche({ departementId: 'dep-1' }));

    const perimetre = await service.pour(
      { id: 'chef-x', roles: ['CHEF_DEPARTEMENT'] },
      SANS_RESTRICTION,
    );

    expect(perimetre).toEqual({ departementIds: [], sectionIds: [], filiereIds: [] });
    expect(prisma.filiere.findMany).not.toHaveBeenCalled();
    expect(avertissement).toHaveBeenCalledTimes(1);
    expect(avertissement.mock.calls[0][0]).toContain('chef-x');
    expect(avertissement.mock.calls[0][0]).toContain('CHEF_DEPARTEMENT');
  });

  it('CHEF_SECTION sans aucune section active : périmètre vide et avertissement', async () => {
    prisma.personnel.findUnique.mockResolvedValue(fiche());

    const perimetre = await service.pour({ id: 'cs-x', roles: ['CHEF_SECTION'] }, SANS_RESTRICTION);

    expect(perimetre).toEqual({ departementIds: [], sectionIds: [], filiereIds: [] });
    expect(avertissement).toHaveBeenCalledTimes(1);
  });

  it('compte sans fiche du personnel : périmètre vide et avertissement', async () => {
    prisma.personnel.findUnique.mockResolvedValue(null);

    const perimetre = await service.pour(
      { id: 'u-x', roles: ['SECRETAIRE_DEPARTEMENT'] },
      SANS_RESTRICTION,
    );

    expect(perimetre).toEqual({ departementIds: [], sectionIds: [], filiereIds: [] });
    expect(avertissement.mock.calls[0][0]).toContain('aucune fiche du personnel');
  });

  it('fiche du personnel désactivée : aucun périmètre, même si elle dirige un département', async () => {
    prisma.personnel.findUnique.mockResolvedValue(
      fiche({ actif: false, departementDirige: { id: 'dep-1' } }),
    );

    const perimetre = await service.pour(
      { id: 'u-x', roles: ['CHEF_DEPARTEMENT'] },
      SANS_RESTRICTION,
    );

    expect(perimetre).toEqual({ departementIds: [], sectionIds: [], filiereIds: [] });
    expect(avertissement.mock.calls[0][0]).toContain('désactivée');
  });

  it('aucun rôle à périmètre ni sans restriction (ENSEIGNANT seul) : vide, sans requête ni avertissement', async () => {
    const perimetre = await service.pour({ id: 'ens-1', roles: ['ENSEIGNANT'] }, SANS_RESTRICTION);

    expect(perimetre).toEqual({ departementIds: [], sectionIds: [], filiereIds: [] });
    expect(prisma.personnel.findUnique).not.toHaveBeenCalled();
    expect(avertissement).not.toHaveBeenCalled();
  });

  it('les journaux ne contiennent que l\'identifiant du compte (aucune donnée nominative)', async () => {
    prisma.personnel.findUnique.mockResolvedValue(null);

    await service.pour({ id: 'u-x', roles: ['CHEF_DEPARTEMENT'] }, SANS_RESTRICTION);

    expect(avertissement.mock.calls[0][0]).not.toMatch(/@/);
  });
});
