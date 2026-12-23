import { ConflictException, NotFoundException } from '@nestjs/common';
import { makePerimetre } from '../../../test/perimetre-test';
import { makeMoodleSyncInactif } from '../../../test/moodle-sync-test';
import { AuditService } from '../../common/audit/audit.service';
import { CoursClasseService } from '../../pedagogie/cours-classe/cours-classe.service';
import { EpreuveService } from '../../pedagogie/epreuve/epreuve.service';
import { LotNotesService } from '../../pedagogie/lot-notes/lot-notes.service';
import { NoteEtudiantService } from '../../pedagogie/note-etudiant/note-etudiant.service';
import {
  ROLES_LECTURE_PERSONNEL,
  ROLES_LECTURE_SANS_PERIMETRE_PERSONNEL,
} from '../../personnel/personnel.roles';
import { PersonnelService } from '../../personnel/personnel.service';
import { ROLES_LECTURE_REFERENTIELS, ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS } from '../academic.roles';
import { ClasseService } from '../classes/classe.service';
import { DepartementService } from '../departements/departement.service';
import { FiliereService } from '../filieres/filiere.service';
import { ROLES_A_PERIMETRE } from './perimetre.service';
import type { DecideursCircuitNotesService } from '../../pedagogie/lot-notes/decideurs-circuit-notes.service';

/** Décideurs non sollicités par les lectures testées ici (N-03). */
const DECIDEURS_INUTILISES = {} as DecideursCircuitNotesService;

/**
 * Filtre de périmètre (chantier B-03) appliqué aux lectures existantes de
 * CHEF_DEPARTEMENT : la restriction est posée dans la requête Prisma (même
 * \`where\` pour la page et le comptage, donc pagination juste) et un accès
 * direct hors périmètre répond 404.
 */

const DEP = 'dep-1';
const FIL_A = 'fil-a';
const FIL_B = 'fil-b';
const PERIMETRE = { departementIds: [DEP], sectionIds: ['sec-1'], filiereIds: [FIL_A, FIL_B] };

const CHEF = { id: 'chef-1', roles: ['CHEF_DEPARTEMENT'] };
const CHEF_ENSEIGNANT = { id: 'chef-2', roles: ['CHEF_DEPARTEMENT', 'ENSEIGNANT'] };
const ADMIN = { id: 'admin-1', roles: ['ADMIN'] };
const PAGE = { page: 2, limit: 5 };

/** Modèle Prisma simulé : liste, comptage, lecture unique. */
function modele(ligne: unknown = null) {
  return {
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(12),
    findUnique: jest.fn().mockResolvedValue(ligne),
    findFirst: jest.fn().mockResolvedValue(ligne),
  };
}

/** Vérifie la pagination : même \`where\` pour la page et le comptage, skip/take corrects. */
function verifierPagination(m: ReturnType<typeof modele>) {
  const appel = m.findMany.mock.calls[0][0];
  expect(appel).toMatchObject({ skip: 5, take: 5 });
  expect(m.count).toHaveBeenCalledWith({ where: appel.where });
  return appel.where;
}

const audit = new AuditService();

describe('Cohérence des listes de rôles (B-03)', () => {
  it.each([
    ['référentiels académiques', ROLES_LECTURE_REFERENTIELS, ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS],
    ['personnel', ROLES_LECTURE_PERSONNEL, ROLES_LECTURE_SANS_PERIMETRE_PERSONNEL],
  ])('%s : chaque rôle de lecture est sans restriction ou à périmètre', (_nom, lecture, sansRestriction) => {
    for (const role of lecture) {
      const couvert =
        (sansRestriction as readonly string[]).includes(role) ||
        (ROLES_A_PERIMETRE as readonly string[]).includes(role);
      expect({ role, couvert }).toEqual({ role, couvert: true });
    }
    expect(sansRestriction as readonly string[]).not.toContain('CHEF_DEPARTEMENT');
  });
});

describe('Référentiels académiques', () => {
  it('départements : liste restreinte au département dirigé, fiche d\'un autre → 404', async () => {
    const departement = modele(null);
    const service = new DepartementService({ departement } as never, audit, makePerimetre(PERIMETRE));

    await service.findAll({ ...PAGE }, CHEF);
    expect(verifierPagination(departement)).toEqual({ AND: [{ id: { in: [DEP] } }] });

    await expect(service.findOne('dep-autre', CHEF)).rejects.toBeInstanceOf(NotFoundException);
    expect(departement.findUnique.mock.calls[0][0].where).toEqual({
      id: 'dep-autre',
      AND: [{ id: { in: [DEP] } }],
    });
  });

  it('filières : restreintes aux filières du périmètre, combinées aux filtres de la requête', async () => {
    const filiere = modele(null);
    const service = new FiliereService({ filiere } as never, audit, makePerimetre(PERIMETRE));

    await service.findAll({ ...PAGE, departementId: DEP, q: 'lic' }, CHEF);
    expect(verifierPagination(filiere)).toMatchObject({
      departementId: DEP,
      AND: [{ id: { in: [FIL_A, FIL_B] } }],
    });

    await expect(service.findOne('fil-autre', CHEF)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('classes : restreintes aux classes des filières du périmètre, sans écraser le filtre filiereId', async () => {
    const classe = modele(null);
    const service = new ClasseService({ classe } as never, audit, makePerimetre(PERIMETRE));

    await service.findAll({ ...PAGE, filiereId: 'fil-autre' }, CHEF);
    // Le filtre de la requête et la restriction coexistent : une filière hors
    // périmètre demandée explicitement ne renvoie rien.
    expect(verifierPagination(classe)).toMatchObject({
      filiereId: 'fil-autre',
      AND: [{ filiereId: { in: [FIL_A, FIL_B] } }],
    });

    await expect(service.findOne('classe-autre', CHEF)).rejects.toBeInstanceOf(NotFoundException);
    expect(classe.findUnique.mock.calls[0][0].where.AND).toEqual([
      { filiereId: { in: [FIL_A, FIL_B] } },
    ]);
  });

  it('ADMIN, SCOLARITE et DGA_ETUDES : aucune restriction', async () => {
    const classe = modele(null);
    const service = new ClasseService({ classe } as never, audit, makePerimetre(PERIMETRE));

    for (const role of ['ADMIN', 'SCOLARITE', 'DGA_ETUDES']) {
      classe.findMany.mockClear();
      await service.findAll({ ...PAGE }, { id: 'u', roles: [role, 'CHEF_DEPARTEMENT'] });
      expect(classe.findMany.mock.calls[0][0].where.AND).toBeUndefined();
    }
  });
});

describe('Personnel (TODO(B-03) de B-02)', () => {
  it('liste restreinte au personnel du département dirigé ; fiche d\'un autre département → 404', async () => {
    const personnel = modele(null);
    const service = new PersonnelService({ personnel } as never, audit, makePerimetre(PERIMETRE));

    await service.findAll({ ...PAGE, actif: true }, CHEF);
    expect(verifierPagination(personnel)).toMatchObject({
      actif: true,
      AND: [{ departementId: { in: [DEP] } }],
    });

    await expect(service.findOne('pers-autre', CHEF)).rejects.toBeInstanceOf(NotFoundException);
    expect(personnel.findUnique.mock.calls[0][0].where).toEqual({
      id: 'pers-autre',
      AND: [{ departementId: { in: [DEP] } }],
    });
  });

  it.each(['ADMIN', 'RH', 'DGA_ETUDES', 'DIRECTEUR_GENERAL'])('%s : aucune restriction', async (role) => {
    const personnel = modele(null);
    const service = new PersonnelService({ personnel } as never, audit, makePerimetre(PERIMETRE));

    await service.findAll({ ...PAGE }, { id: 'u', roles: [role] });

    expect(personnel.findMany.mock.calls[0][0].where.AND).toBeUndefined();
  });

  it('chef sans rattachement : liste filtrée sur un ensemble vide (rien), jamais tout', async () => {
    const personnel = modele(null);
    const service = new PersonnelService({ personnel } as never, audit, makePerimetre({}));

    await service.findAll({ ...PAGE }, CHEF);

    expect(personnel.findMany.mock.calls[0][0].where.AND).toEqual([
      { departementId: { in: [] } },
    ]);
  });
});

describe('Pédagogie', () => {
  const filtreClasse = { classe: { filiereId: { in: [FIL_A, FIL_B] } } };

  function prismaPedagogie() {
    return {
      coursClasse: modele(null),
      epreuve: modele(null),
      noteEtudiant: modele(null),
      lotNotes: modele(null),
      enseignant: { findFirst: jest.fn().mockResolvedValue({ id: 'ens-chef' }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
  }

  it('cours-classes : liste restreinte aux filières du périmètre ; accès direct hors périmètre → 404', async () => {
    const prisma = prismaPedagogie();
    const service = new CoursClasseService(
      prisma as never,
      audit,
      makeMoodleSyncInactif(),
      makePerimetre(PERIMETRE),
    );

    await service.findAll({ ...PAGE }, CHEF);
    expect(verifierPagination(prisma.coursClasse)).toEqual({
      coursId: undefined,
      classeId: undefined,
      AND: [{ OR: [filtreClasse] }],
    });
    expect(prisma.enseignant.findFirst).not.toHaveBeenCalled();

    await expect(service.findOne('cc-autre', CHEF)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.coursClasse.findUnique.mock.calls[0][0].where).toEqual({
      id: 'cc-autre',
      AND: [{ OR: [filtreClasse] }],
    });
  });

  it('cours-classes : CHEF_DEPARTEMENT + ENSEIGNANT voit l\'union (périmètre OU ses cours)', async () => {
    const prisma = prismaPedagogie();
    const service = new CoursClasseService(
      prisma as never,
      audit,
      makeMoodleSyncInactif(),
      makePerimetre(PERIMETRE),
    );

    await service.findAll({ ...PAGE }, CHEF_ENSEIGNANT);

    expect(prisma.coursClasse.findMany.mock.calls[0][0].where.AND).toEqual([
      { OR: [filtreClasse, { cours: { enseignantId: 'ens-chef' } }] },
    ]);
  });

  it('épreuves : restreintes aux cours-classes des filières du périmètre ; hors périmètre → 404', async () => {
    const prisma = prismaPedagogie();
    const service = new EpreuveService(prisma as never, audit, makePerimetre(PERIMETRE));

    await service.findAll({ ...PAGE }, CHEF);
    expect(verifierPagination(prisma.epreuve)).toMatchObject({
      AND: [{ coursClasse: filtreClasse }],
    });

    await expect(service.findOne('ep-autre', CHEF)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('épreuves : ENSEIGNANT garde la lecture complète d\'avant B-03', async () => {
    const prisma = prismaPedagogie();
    const service = new EpreuveService(prisma as never, audit, makePerimetre(PERIMETRE));

    await service.findAll({ ...PAGE }, { id: 'ens', roles: ['ENSEIGNANT'] });

    expect(prisma.epreuve.findMany.mock.calls[0][0].where.AND).toBeUndefined();
  });

  it('notes : liste restreinte, consultation journalisée avec la mention du périmètre ; hors périmètre → 404 sans journal', async () => {
    const prisma = prismaPedagogie();
    const auditNotes = new AuditService();
    jest.spyOn(auditNotes, 'record');
    const service = new NoteEtudiantService(prisma as never, auditNotes, makePerimetre(PERIMETRE));

    await service.findAll({ ...PAGE }, CHEF);
    expect(verifierPagination(prisma.noteEtudiant)).toMatchObject({
      AND: [{ OR: [{ epreuve: { coursClasse: filtreClasse } }] }],
    });
    const consultation = (auditNotes.record as jest.Mock).mock.calls[0][1];
    expect(consultation.details.filtres).toMatchObject({ perimetreAcademique: true });

    (auditNotes.record as jest.Mock).mockClear();
    await expect(service.findOne('note-autre', CHEF)).rejects.toBeInstanceOf(NotFoundException);
    expect(auditNotes.record).not.toHaveBeenCalled();
  });

  it('lots de notes : liste restreinte et combinée au filtre département ; hors périmètre → 404', async () => {
    const prisma = prismaPedagogie();
    const service = new LotNotesService(prisma as never, audit, makePerimetre(PERIMETRE), DECIDEURS_INUTILISES);

    await service.findAll({ ...PAGE, departementId: DEP }, CHEF);
    expect(verifierPagination(prisma.lotNotes)).toMatchObject({
      coursClasse: {
        OR: [filtreClasse],
        classe: { filiere: { departementId: DEP } },
      },
    });

    await expect(service.findOne('lot-autre', CHEF)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.lotNotes.findFirst.mock.calls[0][0].where).toEqual({
      id: 'lot-autre',
      coursClasse: { OR: [filtreClasse] },
    });
  });

  it('DGA_ETUDES et ADMIN : aucune restriction sur les cours-classes, notes et lots', async () => {
    const prisma = prismaPedagogie();
    const perimetre = makePerimetre(PERIMETRE);
    const cours = new CoursClasseService(prisma as never, audit, makeMoodleSyncInactif(), perimetre);
    const notes = new NoteEtudiantService(prisma as never, audit, perimetre);
    const lots = new LotNotesService(prisma as never, audit, perimetre, DECIDEURS_INUTILISES);

    await cours.findAll({ ...PAGE }, ADMIN);
    await notes.findAll({ ...PAGE }, { id: 'dga', roles: ['DGA_ETUDES'] });
    await lots.findAll({ ...PAGE }, ADMIN);

    expect(prisma.coursClasse.findMany.mock.calls[0][0].where.AND).toBeUndefined();
    expect(prisma.noteEtudiant.findMany.mock.calls[0][0].where.AND).toBeUndefined();
    expect(prisma.lotNotes.findMany.mock.calls[0][0].where.coursClasse).toBeUndefined();
  });
});

describe('Rattachement d\'une filière à une section (B-03)', () => {
  function prismaFiliere(section: unknown) {
    const filiere = {
      ...modele({ id: 'fil-1', departementId: DEP, sectionId: null }),
      create: jest.fn().mockResolvedValue({ id: 'fil-1', code: 'F', nom: 'F', departementId: DEP }),
      update: jest.fn().mockResolvedValue({ id: 'fil-1' }),
    };
    // Code libre : aucune filière existante pour ce code.
    filiere.findUnique.mockImplementation(({ where }: { where: { id?: string } }) =>
      Promise.resolve(where.id ? { id: 'fil-1', departementId: DEP, sectionId: null } : null),
    );
    const prisma = {
      filiere,
      departement: { findUnique: jest.fn().mockResolvedValue({ id: DEP }) },
      sectionAcademique: { findUnique: jest.fn().mockResolvedValue(section) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation((callback: (tx: unknown) => unknown) => callback(prisma));
    return prisma;
  }

  it('création rattachée à une section du même département : acceptée', async () => {
    const prisma = prismaFiliere({ departementId: DEP, actif: true });
    const service = new FiliereService(prisma as never, audit, makePerimetre({}));

    await service.create({ code: 'F', nom: 'F', departementId: DEP, sectionId: 'sec-1' }, 'a');

    expect(prisma.filiere.create.mock.calls[0][0].data).toMatchObject({ sectionId: 'sec-1' });
  });

  it('section d\'un autre département (ou filière sans département) : 409', async () => {
    const prisma = prismaFiliere({ departementId: 'dep-autre', actif: true });
    const service = new FiliereService(prisma as never, audit, makePerimetre({}));

    await expect(
      service.create({ code: 'F', nom: 'F', departementId: DEP, sectionId: 'sec-1' }, 'a'),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(service.create({ code: 'F', nom: 'F', sectionId: 'sec-1' }, 'a')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.filiere.create).not.toHaveBeenCalled();
  });

  it('section désactivée : 409 ; section introuvable : 404', async () => {
    const inactive = prismaFiliere({ departementId: DEP, actif: false });
    await expect(
      new FiliereService(inactive as never, audit, makePerimetre({})).update(
        'fil-1',
        { sectionId: 'sec-1' },
        'a',
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const absente = prismaFiliere(null);
    await expect(
      new FiliereService(absente as never, audit, makePerimetre({})).update(
        'fil-1',
        { sectionId: 'sec-1' },
        'a',
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('changer le département d\'une filière rattachée à une section : 409 ; détacher (null) : accepté', async () => {
    const prisma = prismaFiliere({ departementId: DEP, actif: true });
    prisma.filiere.findUnique.mockImplementation(({ where }: { where: { id?: string } }) =>
      Promise.resolve(where.id ? { id: 'fil-1', departementId: DEP, sectionId: 'sec-1' } : null),
    );
    const service = new FiliereService(prisma as never, audit, makePerimetre({}));

    await expect(service.update('fil-1', { departementId: 'dep-autre' }, 'a')).rejects.toBeInstanceOf(
      ConflictException,
    );

    await service.update('fil-1', { sectionId: null }, 'a');
    expect(prisma.filiere.update.mock.calls[0][0].data).toMatchObject({ sectionId: null });
  });
});
