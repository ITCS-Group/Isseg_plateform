import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EtapeCircuitNotes, StatutValidation } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { NoteEtudiantService } from './note-etudiant.service';
import { makePerimetre } from '../../../test/perimetre-test';

// ── Mock Prisma ───────────────────────────────────────────────────────────────
interface PrismaMock {
  noteEtudiant: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
  };
  epreuve: { findUnique: jest.Mock };
  inscription: { findUnique: jest.Mock };
  enseignant: { findFirst: jest.Mock };
  auditLog: {
    create: jest.Mock;
  };
  /** Lecture `FOR SHARE` du lot de notes (verrouillage N-02). */
  $queryRaw: jest.Mock;
  /** Transaction interactive : le callback reçoit le mock lui-même. */
  $transaction: jest.Mock;
}

const EPREUVE_ID = 'ep-1';
const INSCRIPTION_ID = 'insc-1';
const TEACHER_USER_ID = 'user-teacher-1';
const ADMIN_USER = { id: 'admin-1', roles: ['ADMIN'] };
const TEACHER_USER = { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] };

/** Pagination par défaut (cf. PaginationDto) — évite de la répéter dans chaque appel. */
const PAGE_DEFAUT = { page: 1, limit: 20 };

function makeEpreuveWithChain(
  overrides: { statutValidation?: StatutValidation; enseignantUserId?: string } = {},
) {
  const { statutValidation = StatutValidation.APPROUVE, enseignantUserId = TEACHER_USER_ID } = overrides;
  return {
    id: EPREUVE_ID,
    coursClasseId: 'cc-1',
    type: 'CC',
    createdAt: new Date(),
    updatedAt: new Date(),
    coursClasse: {
      id: 'cc-1',
      coursId: 'cours-1',
      classeId: 'classe-1',
      createdAt: new Date(),
      cours: {
        id: 'cours-1',
        statutValidation,
        enseignant: {
          id: 'ens-1',
          personnelId: 'pers-1',
          personnel: { id: 'pers-1', userId: enseignantUserId },
        },
      },
    },
  };
}

function makeCreatedRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'note-1',
    epreuveId: EPREUVE_ID,
    inscriptionId: INSCRIPTION_ID,
    noteBrute: 14.5,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    epreuve: {
      type: 'CC',
      coursClasseId: 'cc-1',
      coursClasse: {
        cours: { codeCours: 'SEDU-L3-S1-101', titre: 'Psychologie de l’Éducation' },
        classe: { libelle: 'Licence 3 Section A' },
      },
    },
    inscription: {
      anneeId: 'annee-1',
      etudiant: {
        matriculeUnique: 'ISSEG-2024-0123',
        utilisateur: { nom: 'DIALLO', prenom: 'Mamadou' },
      },
    },
    ...overrides,
  };
}

function makeDto(overrides: Record<string, unknown> = {}) {
  const base = makeCreatedRow();
  return {
    id: base.id,
    epreuveId: base.epreuveId,
    inscriptionId: base.inscriptionId,
    noteBrute: base.noteBrute,
    createdAt: base.createdAt,
    updatedAt: base.updatedAt,
    epreuveType: base.epreuve.type,
    coursCode: base.epreuve.coursClasse.cours.codeCours,
    coursTitre: base.epreuve.coursClasse.cours.titre,
    classeLibelle: base.epreuve.coursClasse.classe.libelle,
    etudiantNom: base.inscription.etudiant.utilisateur.nom,
    etudiantPrenom: base.inscription.etudiant.utilisateur.prenom,
    etudiantMatricule: base.inscription.etudiant.matriculeUnique,
    ...overrides,
  };
}

/** Acteur des mutations. Prisma est mocké : aucune contrainte de clé étrangère. */
const acteurId = 'acteur-1';

describe('NoteEtudiantService — create', () => {
  let service: NoteEtudiantService;
  let audit: AuditService;
  let prisma: PrismaMock;

  const dto = { epreuveId: EPREUVE_ID, inscriptionId: INSCRIPTION_ID, noteBrute: 14.5 };

  beforeEach(() => {
    prisma = {
      noteEtudiant: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
      epreuve: { findUnique: jest.fn() },
      inscription: { findUnique: jest.fn() },
      enseignant: { findFirst: jest.fn() },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new NoteEtudiantService(prisma as never, audit, makePerimetre({}));
  });

  describe('verrouillage (N-02)', () => {
    beforeEach(() => {
      prisma.epreuve.findUnique.mockResolvedValue(makeEpreuveWithChain());
      prisma.inscription.findUnique.mockResolvedValue({ id: INSCRIPTION_ID, anneeId: 'annee-1', classeId: 'classe-1' });
      prisma.noteEtudiant.findUnique.mockResolvedValue(null);
      prisma.noteEtudiant.create.mockResolvedValue(makeCreatedRow());
    });

    it('lot à SAISIE_ENSEIGNANT : création autorisée, lot lu avec la clé de la note', async () => {
      prisma.$queryRaw.mockResolvedValue([
        { id: 'lot-1', etapeCourante: EtapeCircuitNotes.SAISIE_ENSEIGNANT },
      ]);

      await service.create(dto, TEACHER_USER);

      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      const [, ...valeurs] = prisma.$queryRaw.mock.calls[0];
      expect(valeurs).toEqual(['cc-1', 'annee-1', 'NORMALE']);
      expect(prisma.noteEtudiant.create).toHaveBeenCalled();
    });

    it('lot à SECTION → ConflictException, aucune écriture ni audit', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: 'lot-1', etapeCourante: EtapeCircuitNotes.SECTION }]);

      await expect(service.create(dto, TEACHER_USER)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('ADMIN n’est pas dispensé du verrouillage', async () => {
      prisma.$queryRaw.mockResolvedValue([{ id: 'lot-1', etapeCourante: EtapeCircuitNotes.PUBLIE }]);

      await expect(service.create(dto, ADMIN_USER)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
    });
  });

  it('1 — création réussie par l’enseignant propriétaire', async () => {
    prisma.epreuve.findUnique.mockResolvedValue(makeEpreuveWithChain());
    prisma.inscription.findUnique.mockResolvedValue({ id: INSCRIPTION_ID, classeId: 'classe-1' });
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);
    prisma.noteEtudiant.create.mockResolvedValue(makeCreatedRow());

    const result = await service.create(dto, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] });

    expect(prisma.noteEtudiant.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { epreuveId: EPREUVE_ID, inscriptionId: INSCRIPTION_ID, noteBrute: 14.5 },
      }),
    );
    expect(result.id).toBe('note-1');
    expect(result.noteBrute).toBe(14.5);
  });

  it('2 — Epreuve inexistante → NotFoundException', async () => {
    prisma.epreuve.findUnique.mockResolvedValue(null);

    await expect(
      service.create(dto, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
  });

  it('3 — Inscription inexistante → NotFoundException', async () => {
    prisma.epreuve.findUnique.mockResolvedValue(makeEpreuveWithChain());
    prisma.inscription.findUnique.mockResolvedValue(null);

    await expect(
      service.create(dto, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
  });

  it('4 — note déjà existante → ConflictException', async () => {
    prisma.epreuve.findUnique.mockResolvedValue(makeEpreuveWithChain());
    prisma.inscription.findUnique.mockResolvedValue({ id: INSCRIPTION_ID, classeId: 'classe-1' });
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow());

    await expect(
      service.create(dto, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
  });

  it('étudiant d’une autre classe → ConflictException, ADMIN compris, aucune écriture', async () => {
    prisma.epreuve.findUnique.mockResolvedValue(makeEpreuveWithChain());
    prisma.inscription.findUnique.mockResolvedValue({ id: INSCRIPTION_ID, classeId: 'autre-classe' });
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);

    for (const user of [TEACHER_USER, ADMIN_USER]) {
      await expect(service.create(dto, user)).rejects.toThrow("n'est pas inscrit dans la classe");
    }
    expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
  });

  it('5 — cours scénarisé non APPROUVE → ConflictException, aucune écriture', async () => {
    prisma.epreuve.findUnique.mockResolvedValue(
      makeEpreuveWithChain({ statutValidation: StatutValidation.EN_ATTENTE }),
    );
    prisma.inscription.findUnique.mockResolvedValue({ id: INSCRIPTION_ID, classeId: 'classe-1' });
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);

    await expect(
      service.create(dto, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
  });

  it('6 — utilisateur ENSEIGNANT non propriétaire → ForbiddenException, aucune écriture', async () => {
    prisma.epreuve.findUnique.mockResolvedValue(
      makeEpreuveWithChain({ enseignantUserId: 'user-other-teacher' }),
    );
    prisma.inscription.findUnique.mockResolvedValue({ id: INSCRIPTION_ID, classeId: 'classe-1' });
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);

    await expect(
      service.create(dto, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
  });

  it('7 — la chaîne Epreuve → CoursClasse → CoursScenarise → Enseignant → Personnel est bien résolue en une requête', async () => {
    prisma.epreuve.findUnique.mockResolvedValue(makeEpreuveWithChain());
    prisma.inscription.findUnique.mockResolvedValue({ id: INSCRIPTION_ID, classeId: 'classe-1' });
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);
    prisma.noteEtudiant.create.mockResolvedValue(makeCreatedRow());

    await service.create(dto, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] });

    expect(prisma.epreuve.findUnique).toHaveBeenCalledWith({
      where: { id: EPREUVE_ID },
      include: {
        coursClasse: {
          include: {
            cours: {
              include: {
                enseignant: { include: { personnel: true } },
              },
            },
          },
        },
      },
    });
  });

  it('ADMIN contourne la vérification de propriété même sans être le titulaire', async () => {
    prisma.epreuve.findUnique.mockResolvedValue(
      makeEpreuveWithChain({ enseignantUserId: 'user-other-teacher' }),
    );
    prisma.inscription.findUnique.mockResolvedValue({ id: INSCRIPTION_ID, classeId: 'classe-1' });
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);
    prisma.noteEtudiant.create.mockResolvedValue(makeCreatedRow());

    const result = await service.create(dto, { id: 'admin-1', roles: ['ADMIN'] });

    expect(result.id).toBe('note-1');
    expect(prisma.noteEtudiant.create).toHaveBeenCalled();
  });
});

describe('NoteEtudiantService — findAll', () => {
  let service: NoteEtudiantService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      noteEtudiant: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
      epreuve: { findUnique: jest.fn() },
      inscription: { findUnique: jest.fn() },
      enseignant: { findFirst: jest.fn() },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new NoteEtudiantService(prisma as never, audit, makePerimetre({}));
  });

  it('1 — ADMIN, liste sans filtre : findMany appelé, résultats enrichis mappés via toDto', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow()]);

    const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN_USER);

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalled();
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toEqual(makeDto());
  });

  it('2 — filtre epreuveId : présent tel quel dans le where (ADMIN)', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([]);

    await service.findAll({ ...PAGE_DEFAUT, epreuveId: EPREUVE_ID }, ADMIN_USER);

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { epreuveId: EPREUVE_ID, inscriptionId: undefined } }),
    );
  });

  it('3 — filtre inscriptionId : présent tel quel dans le where (ADMIN)', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([]);

    await service.findAll({ ...PAGE_DEFAUT, inscriptionId: INSCRIPTION_ID }, ADMIN_USER);

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { epreuveId: undefined, inscriptionId: INSCRIPTION_ID } }),
    );
  });

  it('4 — filtres combinés : les deux présents simultanément dans le where (ADMIN)', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([]);

    await service.findAll(
      { ...PAGE_DEFAUT, epreuveId: EPREUVE_ID, inscriptionId: INSCRIPTION_ID },
      ADMIN_USER,
    );

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { epreuveId: EPREUVE_ID, inscriptionId: INSCRIPTION_ID } }),
    );
  });

  it('5 — aucun résultat : liste vide retournée, aucune exception levée', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([]);
    prisma.noteEtudiant.count.mockResolvedValue(0);

    const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN_USER);

    expect(result.data).toEqual([]);
  });

  it('6 — Decimal converti en number dans le DTO retourné', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow({ noteBrute: 17 })]);

    const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN_USER);

    expect(result.data[0].noteBrute).toBe(17);
    expect(typeof result.data[0].noteBrute).toBe('number');
  });

  it('7 — requête Prisma structurellement conforme (modèle, select enrichi, orderBy, pagination)', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([]);

    await service.findAll({ ...PAGE_DEFAUT }, ADMIN_USER);

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith({
      where: { epreuveId: undefined, inscriptionId: undefined },
      select: {
        id: true,
        epreuveId: true,
        inscriptionId: true,
        noteBrute: true,
        createdAt: true,
        updatedAt: true,
        epreuve: {
          select: {
            type: true,
            coursClasseId: true,
            coursClasse: {
              select: {
                cours: { select: { codeCours: true, titre: true } },
                classe: { select: { libelle: true } },
              },
            },
          },
        },
        inscription: {
          select: {
            anneeId: true,
            etudiant: {
              select: {
                matriculeUnique: true,
                utilisateur: { select: { nom: true, prenom: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: 0,
      take: 20,
    });
  });

  it('8 — ADMIN avec enseignantId fourni : le filtre est transmis tel quel', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([]);

    await service.findAll({ ...PAGE_DEFAUT, enseignantId: 'ens-42' }, ADMIN_USER);

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          epreuve: { coursClasse: { cours: { enseignantId: 'ens-42' } } },
        }),
      }),
    );
  });

  it('9 — ENSEIGNANT : forcé sur son propre id, un enseignantId fourni est ignoré', async () => {
    prisma.enseignant.findFirst.mockResolvedValue({ id: 'ens-self' });
    prisma.noteEtudiant.findMany.mockResolvedValue([]);

    await service.findAll({ ...PAGE_DEFAUT, enseignantId: 'ens-autre' }, TEACHER_USER);

    expect(prisma.enseignant.findFirst).toHaveBeenCalledWith({
      where: { personnel: { userId: TEACHER_USER.id } },
      select: { id: true },
    });
    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          epreuve: { coursClasse: { cours: { enseignantId: 'ens-self' } } },
        }),
      }),
    );
  });

  it('10 — ENSEIGNANT sans fiche Enseignant liée : liste vide, aucun appel findMany', async () => {
    prisma.enseignant.findFirst.mockResolvedValue(null);

    const result = await service.findAll({ ...PAGE_DEFAUT }, TEACHER_USER);

    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({ total: 0, page: 1, limit: 20, totalPages: 1 });
    expect(prisma.noteEtudiant.findMany).not.toHaveBeenCalled();
    expect(prisma.noteEtudiant.count).not.toHaveBeenCalled();
  });

  // ── Pagination (BACK-02-B1) ─────────────────────────────────────────────────

  it('11 — page par défaut : renvoie {data, meta} avec skip=0/take=20', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow()]);
    prisma.noteEtudiant.count.mockResolvedValue(1);

    const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN_USER);

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 }),
    );
    expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
  });

  it('12 — meta.total reflète le comptage réel filtré (count reçoit le même where)', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow()]);
    prisma.noteEtudiant.count.mockResolvedValue(42);

    const result = await service.findAll({ ...PAGE_DEFAUT, epreuveId: EPREUVE_ID }, ADMIN_USER);

    expect(prisma.noteEtudiant.count).toHaveBeenCalledWith({
      where: { epreuveId: EPREUVE_ID, inscriptionId: undefined },
    });
    expect(result.meta.total).toBe(42);
  });

  it('13 — dernière page partielle : skip/take corrects et totalPages arrondi au supérieur', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow()]);
    prisma.noteEtudiant.count.mockResolvedValue(41);

    const result = await service.findAll({ page: 3, limit: 20 }, ADMIN_USER);

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 40, take: 20 }),
    );
    expect(result.meta).toEqual({ total: 41, page: 3, limit: 20, totalPages: 3 });
    expect(result.data).toHaveLength(1);
  });

  it('14 — collection vide : totalPages plancher à 1', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([]);
    prisma.noteEtudiant.count.mockResolvedValue(0);

    const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN_USER);

    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({ total: 0, page: 1, limit: 20, totalPages: 1 });
  });

  it('15 — pagination + filtres existants combinés', async () => {
    prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow()]);
    prisma.noteEtudiant.count.mockResolvedValue(7);

    const result = await service.findAll(
      { page: 2, limit: 5, epreuveId: EPREUVE_ID, inscriptionId: INSCRIPTION_ID },
      ADMIN_USER,
    );

    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { epreuveId: EPREUVE_ID, inscriptionId: INSCRIPTION_ID },
        skip: 5,
        take: 5,
      }),
    );
    expect(result.meta).toEqual({ total: 7, page: 2, limit: 5, totalPages: 2 });
  });

  it('16 — ENSEIGNANT : le scoping RBAC est appliqué au findMany ET au count', async () => {
    prisma.enseignant.findFirst.mockResolvedValue({ id: 'ens-self' });
    prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow()]);
    prisma.noteEtudiant.count.mockResolvedValue(3);

    const result = await service.findAll(
      { page: 1, limit: 2, enseignantId: 'ens-autre' },
      TEACHER_USER,
    );

    const expectedWhere = {
      epreuveId: undefined,
      inscriptionId: undefined,
      epreuve: { coursClasse: { cours: { enseignantId: 'ens-self' } } },
    };
    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expectedWhere, skip: 0, take: 2 }),
    );
    expect(prisma.noteEtudiant.count).toHaveBeenCalledWith({ where: expectedWhere });
    expect(result.meta).toEqual({ total: 3, page: 1, limit: 2, totalPages: 2 });
  });

  // ── Journal de consultation (P0-06) ─────────────────────────────────────────
  describe('journal de consultation', () => {
    const auditData = () => prisma.auditLog.create.mock.calls[0][0].data;

    it('liste filtrée par épreuve : UNE entrée READ (pas une par ligne), entityId = épreuve', async () => {
      prisma.noteEtudiant.findMany.mockResolvedValue([
        makeCreatedRow({ id: 'n1' }),
        makeCreatedRow({ id: 'n2' }),
      ]);
      prisma.noteEtudiant.count.mockResolvedValue(2);

      await service.findAll({ ...PAGE_DEFAUT, epreuveId: EPREUVE_ID }, ADMIN_USER);

      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect((audit.record as jest.Mock).mock.calls[0][0]).toBe(prisma);
      expect(auditData()).toMatchObject({
        action: 'READ',
        entity: 'NoteEtudiant',
        entityId: EPREUVE_ID,
        utilisateurId: ADMIN_USER.id,
      });
      expect(auditData().details).toEqual({
        perimetre: 'epreuve',
        filtres: {
          epreuveId: EPREUVE_ID,
          inscriptionId: null,
          enseignantId: null,
          enseignantImpose: false,
          page: 1,
          limit: 20,
        },
        nombreLignes: 2,
      });
    });

    it('liste filtrée par inscription seule : entityId = inscription', async () => {
      prisma.noteEtudiant.findMany.mockResolvedValue([]);

      await service.findAll({ ...PAGE_DEFAUT, inscriptionId: INSCRIPTION_ID }, ADMIN_USER);

      expect(auditData().entityId).toBe(INSCRIPTION_ID);
      expect(auditData().details).toMatchObject({ perimetre: 'inscription', nombreLignes: 0 });
    });

    it('liste sans filtre : entityId = \'*\'', async () => {
      prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow()]);

      await service.findAll({ ...PAGE_DEFAUT }, ADMIN_USER);

      expect(auditData().entityId).toBe('*');
      expect(auditData().details).toMatchObject({ perimetre: null, nombreLignes: 1 });
    });

    it('ENSEIGNANT : périmètre = son propre enseignantId imposé', async () => {
      prisma.enseignant.findFirst.mockResolvedValue({ id: 'ens-self' });
      prisma.noteEtudiant.findMany.mockResolvedValue([]);

      await service.findAll({ ...PAGE_DEFAUT, enseignantId: 'ens-autre' }, TEACHER_USER);

      expect(auditData()).toMatchObject({ entityId: 'ens-self', utilisateurId: TEACHER_USER.id });
      expect(auditData().details).toMatchObject({
        perimetre: 'enseignant',
        filtres: expect.objectContaining({ enseignantId: 'ens-self', enseignantImpose: true }),
      });
    });

    it('ENSEIGNANT sans fiche : la consultation (vide) est tout de même journalisée', async () => {
      prisma.enseignant.findFirst.mockResolvedValue(null);

      await service.findAll({ ...PAGE_DEFAUT }, TEACHER_USER);

      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
      expect(auditData()).toMatchObject({ entityId: '*' });
      expect(auditData().details).toMatchObject({ nombreLignes: 0 });
    });

    it('ni valeur de note ni identité d\'étudiant dans le journal', async () => {
      prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow()]);

      const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN_USER);

      const serialise = JSON.stringify(auditData());
      expect(serialise).not.toContain(result.data[0].etudiantNom);
      expect(serialise).not.toContain(String(result.data[0].etudiantMatricule));
    });

    it('échec d\'écriture de l\'audit : la consultation échoue au lieu de renvoyer les notes', async () => {
      prisma.noteEtudiant.findMany.mockResolvedValue([makeCreatedRow()]);
      prisma.auditLog.create.mockRejectedValue(new Error('boom audit'));

      await expect(service.findAll({ ...PAGE_DEFAUT }, ADMIN_USER)).rejects.toThrow('boom audit');
    });
  });
});

describe('NoteEtudiantService — findOne', () => {
  let service: NoteEtudiantService;
  let audit: AuditService;
  let prisma: PrismaMock;

  const NOTE_ID = 'note-1';

  beforeEach(() => {
    prisma = {
      noteEtudiant: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        count: jest.fn().mockResolvedValue(1),
      },
      epreuve: { findUnique: jest.fn() },
      inscription: { findUnique: jest.fn() },
      enseignant: { findFirst: jest.fn() },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new NoteEtudiantService(prisma as never, audit, makePerimetre({}));
  });

  it('1 — récupération réussie : DTO complet enrichi retourné', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    const result = await service.findOne(NOTE_ID, ADMIN_USER);

    expect(result).toEqual(makeDto({ id: NOTE_ID }));
  });

  it('2 — note inexistante → NotFoundException, aucune autre action', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);

    await expect(service.findOne('absent', ADMIN_USER)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
    expect(prisma.noteEtudiant.delete).not.toHaveBeenCalled();
  });

  it('3 — l’UUID reçu est transmis tel quel à Prisma', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.findOne(NOTE_ID, ADMIN_USER);

    expect(prisma.noteEtudiant.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: NOTE_ID } }),
    );
  });

  it('4 — requête Prisma structurellement conforme (where + select enrichi)', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.findOne(NOTE_ID, ADMIN_USER);

    expect(prisma.noteEtudiant.findUnique).toHaveBeenCalledWith({
      where: { id: NOTE_ID },
      select: {
        id: true,
        epreuveId: true,
        inscriptionId: true,
        noteBrute: true,
        createdAt: true,
        updatedAt: true,
        epreuve: {
          select: {
            type: true,
            coursClasseId: true,
            coursClasse: {
              select: {
                cours: { select: { codeCours: true, titre: true } },
                classe: { select: { libelle: true } },
              },
            },
          },
        },
        inscription: {
          select: {
            anneeId: true,
            etudiant: {
              select: {
                matriculeUnique: true,
                utilisateur: { select: { nom: true, prenom: true } },
              },
            },
          },
        },
      },
    });
  });

  it('5 — Decimal converti en number dans le DTO retourné', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID, noteBrute: 8 }));

    const result = await service.findOne(NOTE_ID, ADMIN_USER);

    expect(result.noteBrute).toBe(8);
    expect(typeof result.noteBrute).toBe('number');
  });

  it('6 — aucune opération d’écriture déclenchée', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.findOne(NOTE_ID, ADMIN_USER);

    expect(prisma.noteEtudiant.create).not.toHaveBeenCalled();
    expect(prisma.noteEtudiant.delete).not.toHaveBeenCalled();
  });

  // ── Journal de consultation (P0-06) ─────────────────────────────────────────

  it('7 — consultation journalisée : UNE entrée READ, entityId = id de la note, hors transaction', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.findOne(NOTE_ID, ADMIN_USER);

    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect((audit.record as jest.Mock).mock.calls[0][0]).toBe(prisma);
    expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      action: 'READ',
      entity: 'NoteEtudiant',
      entityId: NOTE_ID,
      utilisateurId: ADMIN_USER.id,
    });
  });

  it('8 — ni la valeur de la note ni l’identité de l’étudiant dans le journal', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    const result = await service.findOne(NOTE_ID, ADMIN_USER);

    const serialise = JSON.stringify(prisma.auditLog.create.mock.calls[0][0].data);
    expect(serialise).not.toContain(result.etudiantNom);
    expect(serialise).not.toContain(String(result.etudiantMatricule));
  });

  it('9 — échec d’écriture de l’audit : la consultation échoue', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.auditLog.create.mockRejectedValue(new Error('boom audit'));

    await expect(service.findOne(NOTE_ID, ADMIN_USER)).rejects.toThrow('boom audit');
  });

  it('10 — note inexistante : aucun audit de consultation', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);

    await expect(service.findOne('absent', ADMIN_USER)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});

// ── update ─────────────────────────────────────────────────────────────────
interface TxMock {
  noteEtudiant: { update: jest.Mock };
  noteEtudiantHistory: { create: jest.Mock };
  $queryRaw: jest.Mock;
}
interface PrismaMockTx {
  noteEtudiant: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
  $transaction: jest.Mock;
}

function makeNoteWithChain(
  overrides: { noteBrute?: number; enseignantUserId?: string; id?: string; classeId?: string } = {},
) {
  const { noteBrute = 14.5, enseignantUserId = TEACHER_USER_ID, id = 'note-1', classeId = 'classe-1' } = overrides;
  return {
    id,
    epreuveId: EPREUVE_ID,
    inscriptionId: INSCRIPTION_ID,
    noteBrute,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    epreuve: {
      type: 'CC',
      coursClasseId: 'cc-1',
      coursClasse: {
        classeId: 'classe-1',
        cours: {
          codeCours: 'SEDU-L3-S1-101',
          titre: 'Psychologie de l’Éducation',
          enseignant: {
            personnel: { userId: enseignantUserId },
          },
        },
        classe: { libelle: 'Licence 3 Section A' },
      },
    },
    inscription: {
      anneeId: 'annee-1',
      classeId,
      etudiant: {
        matriculeUnique: 'ISSEG-2024-0123',
        utilisateur: { nom: 'DIALLO', prenom: 'Mamadou' },
      },
    },
  };
}

describe('NoteEtudiantService — update', () => {
  let service: NoteEtudiantService;
  let audit: AuditService;
  let prisma: PrismaMockTx;
  let tx: TxMock;

  beforeEach(() => {
    tx = {
      noteEtudiant: { update: jest.fn() },
      noteEtudiantHistory: { create: jest.fn() },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    prisma = {
      noteEtudiant: { findUnique: jest.fn() },
      $transaction: jest.fn((cb: (t: TxMock) => unknown) => cb(tx)),
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new NoteEtudiantService(prisma as never, audit, makePerimetre({}));
  });

  it('étudiant d’une autre classe → ConflictException, aucune écriture', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeNoteWithChain({ classeId: 'autre-classe' }));

    await expect(service.update('note-1', { noteBrute: 12 }, TEACHER_USER)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('1 — modification réussie par l’enseignant propriétaire', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(
      makeNoteWithChain({ noteBrute: 12 }),
    );
    tx.noteEtudiant.update.mockResolvedValue(makeCreatedRow({ noteBrute: 15 }));
    tx.noteEtudiantHistory.create.mockResolvedValue({});

    const result = await service.update(
      'note-1',
      { noteBrute: 15, motif: 'Correction' },
      { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] },
    );

    expect(tx.noteEtudiant.update).toHaveBeenCalledWith({
      where: { id: 'note-1' },
      data: { noteBrute: 15 },
      select: expect.any(Object),
    });
    expect(tx.noteEtudiantHistory.create).toHaveBeenCalledWith({
      data: {
        noteEtudiantId: 'note-1',
        ancienneValeur: 12,
        nouvelleValeur: 15,
        modifieParId: TEACHER_USER_ID,
        motif: 'Correction',
      },
    });
    expect(result.noteBrute).toBe(15);
  });

  it('2 — note inexistante → NotFoundException, aucune transaction', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);

    await expect(
      service.update('absent', { noteBrute: 10 }, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('3 — enseignant non propriétaire → ForbiddenException, aucune transaction', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(
      makeNoteWithChain({ enseignantUserId: 'user-other-teacher' }),
    );

    await expect(
      service.update('note-1', { noteBrute: 10 }, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('4 — ADMIN contourne la vérification de propriété', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(
      makeNoteWithChain({ noteBrute: 12, enseignantUserId: 'user-other-teacher' }),
    );
    tx.noteEtudiant.update.mockResolvedValue(makeCreatedRow({ noteBrute: 18 }));
    tx.noteEtudiantHistory.create.mockResolvedValue({});

    const result = await service.update(
      'note-1',
      { noteBrute: 18 },
      { id: 'admin-1', roles: ['ADMIN'] },
    );

    expect(result.noteBrute).toBe(18);
    expect(tx.noteEtudiant.update).toHaveBeenCalled();
  });

  it('5 — DGA_ETUDES contourne la vérification de propriété', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(
      makeNoteWithChain({ noteBrute: 12, enseignantUserId: 'user-other-teacher' }),
    );
    tx.noteEtudiant.update.mockResolvedValue(makeCreatedRow({ noteBrute: 18 }));
    tx.noteEtudiantHistory.create.mockResolvedValue({});

    const result = await service.update(
      'note-1',
      { noteBrute: 18 },
      { id: 'resp-1', roles: ['DGA_ETUDES'] },
    );

    expect(result.noteBrute).toBe(18);
  });

  it('6 — note inchangée : aucune transaction, retour de la note existante', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeNoteWithChain({ noteBrute: 14.5 }));

    const result = await service.update(
      'note-1',
      { noteBrute: 14.5 },
      { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] },
    );

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(result.noteBrute).toBe(14.5);
    expect(result.id).toBe('note-1');
  });

  it('7 — motif absent : historique créé avec motif null', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeNoteWithChain({ noteBrute: 12 }));
    tx.noteEtudiant.update.mockResolvedValue(makeCreatedRow({ noteBrute: 16 }));
    tx.noteEtudiantHistory.create.mockResolvedValue({});

    await service.update('note-1', { noteBrute: 16 }, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] });

    expect(tx.noteEtudiantHistory.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ motif: null }) }),
    );
  });

  it('8 — atomicité : échec de la création d’historique fait échouer toute l’opération, dans la même transaction', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeNoteWithChain({ noteBrute: 12 }));
    tx.noteEtudiant.update.mockResolvedValue(makeCreatedRow({ noteBrute: 16 }));
    tx.noteEtudiantHistory.create.mockRejectedValue(new Error('échec historique'));

    await expect(
      service.update('note-1', { noteBrute: 16 }, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] }),
    ).rejects.toThrow('échec historique');

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.noteEtudiant.update).toHaveBeenCalled();
    expect(tx.noteEtudiantHistory.create).toHaveBeenCalled();
    // Limite du mock : $transaction ici exécute simplement le callback et
    // propage son rejet — il ne simule pas un véritable ROLLBACK PostgreSQL.
    // Ce test vérifie la propagation de l'erreur et que les deux écritures
    // passent par le même appel $transaction (donc le même contexte
    // transactionnel réel en production), pas un rollback effectif en base.
  });

  it('9 — la chaîne de résolution (note + propriété) est chargée en une seule requête', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeNoteWithChain({ noteBrute: 12 }));
    tx.noteEtudiant.update.mockResolvedValue(makeCreatedRow({ noteBrute: 16 }));
    tx.noteEtudiantHistory.create.mockResolvedValue({});

    await service.update('note-1', { noteBrute: 16 }, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] });

    expect(prisma.noteEtudiant.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.noteEtudiant.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'note-1' } }),
    );
  });

  it('10 — epreuveId et inscriptionId ne sont jamais modifiés', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeNoteWithChain({ noteBrute: 12 }));
    tx.noteEtudiant.update.mockResolvedValue(makeCreatedRow({ noteBrute: 16 }));
    tx.noteEtudiantHistory.create.mockResolvedValue({});

    await service.update('note-1', { noteBrute: 16 }, { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] });

    const dataArg = tx.noteEtudiant.update.mock.calls[0][0].data;
    expect(dataArg).toEqual({ noteBrute: 16 });
    expect(dataArg.epreuveId).toBeUndefined();
    expect(dataArg.inscriptionId).toBeUndefined();
  });

  describe('verrouillage (N-02)', () => {
    it('lot à SAISIE_ENSEIGNANT ou absent : modification autorisée, clé du lot transmise', async () => {
      prisma.noteEtudiant.findUnique.mockResolvedValue(makeNoteWithChain({ noteBrute: 12 }));
      tx.noteEtudiant.update.mockResolvedValue(makeCreatedRow({ noteBrute: 16 }));
      tx.noteEtudiantHistory.create.mockResolvedValue({});

      await service.update('note-1', { noteBrute: 16 }, TEACHER_USER);

      const [, ...valeurs] = tx.$queryRaw.mock.calls[0];
      expect(valeurs).toEqual(['cc-1', 'annee-1', 'NORMALE']);
      expect(tx.noteEtudiant.update).toHaveBeenCalled();
    });

    it('lot ayant quitté la saisie → ConflictException, ni modification ni historique ni audit', async () => {
      prisma.noteEtudiant.findUnique.mockResolvedValue(makeNoteWithChain({ noteBrute: 12 }));
      tx.$queryRaw.mockResolvedValue([
        { id: 'lot-1', etapeCourante: EtapeCircuitNotes.CONSEIL_DEPARTEMENT },
      ]);

      await expect(
        service.update('note-1', { noteBrute: 16 }, { id: 'dga-1', roles: ['DGA_ETUDES'] }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tx.noteEtudiant.update).not.toHaveBeenCalled();
      expect(tx.noteEtudiantHistory.create).not.toHaveBeenCalled();
    });

    it('épreuve de rattrapage : lot de la session RATTRAPAGE', async () => {
      const note = makeNoteWithChain({ noteBrute: 12 });
      note.epreuve.type = 'RATTRAPAGE';
      prisma.noteEtudiant.findUnique.mockResolvedValue(note);
      tx.noteEtudiant.update.mockResolvedValue(makeCreatedRow({ noteBrute: 16 }));
      tx.noteEtudiantHistory.create.mockResolvedValue({});

      await service.update('note-1', { noteBrute: 16 }, TEACHER_USER);

      expect(tx.$queryRaw.mock.calls[0].slice(1)).toEqual(['cc-1', 'annee-1', 'RATTRAPAGE']);
    });
  });
});

// ── remove ─────────────────────────────────────────────────────────────────
interface PrismaMockRemove {
  noteEtudiant: { findUnique: jest.Mock; delete: jest.Mock };
  noteEtudiantHistory: { count: jest.Mock; delete: jest.Mock; deleteMany: jest.Mock };
  auditLog: { create: jest.Mock };
  $queryRaw: jest.Mock;
  $transaction: jest.Mock;
}

describe('NoteEtudiantService — remove', () => {
  let service: NoteEtudiantService;
  let audit: AuditService;
  let prisma: PrismaMockRemove;

  const NOTE_ID = 'note-1';

  beforeEach(() => {
    prisma = {
      noteEtudiant: { findUnique: jest.fn(), delete: jest.fn() },
      noteEtudiantHistory: { count: jest.fn(), delete: jest.fn(), deleteMany: jest.fn() },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new NoteEtudiantService(prisma as never, audit, makePerimetre({}));
  });

  it('verrouillage (N-02) : lot ayant quitté la saisie → ConflictException, aucune suppression', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(0);
    prisma.$queryRaw.mockResolvedValue([{ id: 'lot-1', etapeCourante: EtapeCircuitNotes.SECTION }]);

    await expect(service.remove(NOTE_ID, acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$queryRaw.mock.calls[0].slice(1)).toEqual(['cc-1', 'annee-1', 'NORMALE']);
    expect(prisma.noteEtudiant.delete).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('1 — suppression réussie : note existante, aucun historique', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(0);
    prisma.noteEtudiant.delete.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.remove(NOTE_ID, acteurId);

    expect(prisma.noteEtudiant.delete).toHaveBeenCalledWith({ where: { id: NOTE_ID } });
  });

  it('2 — note inexistante → NotFoundException, aucun count, aucun delete', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(null);

    await expect(service.remove('absent', acteurId)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.noteEtudiantHistory.count).not.toHaveBeenCalled();
    expect(prisma.noteEtudiant.delete).not.toHaveBeenCalled();
  });

  it('3 — historique existant (1) → ConflictException, aucune suppression', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(1);

    await expect(service.remove(NOTE_ID, acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.noteEtudiant.delete).not.toHaveBeenCalled();
  });

  it('4 — plusieurs historiques (3) → ConflictException, aucune suppression', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(3);

    await expect(service.remove(NOTE_ID, acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.noteEtudiant.delete).not.toHaveBeenCalled();
  });

  it('5 — aucun historique : suppression exécutée exactement une fois', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(0);
    prisma.noteEtudiant.delete.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.remove(NOTE_ID, acteurId);

    expect(prisma.noteEtudiant.delete).toHaveBeenCalledTimes(1);
  });

  it('6 — filtre historique exact : { where: { noteEtudiantId: id } }', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(0);
    prisma.noteEtudiant.delete.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.remove(NOTE_ID, acteurId);

    expect(prisma.noteEtudiantHistory.count).toHaveBeenCalledWith({
      where: { noteEtudiantId: NOTE_ID },
    });
  });

  // Contrat INVERSÉ par BACK-01, à dessein. Ce test affirmait auparavant que
  // `remove` n'ouvrait aucune transaction, ce qui était exact tant que la
  // suppression était l'unique écriture. L'audit métier en ajoute une seconde :
  // sans transaction, une note pourrait être supprimée sans laisser de trace.
  // L'assertion est donc retournée volontairement, elle n'a pas été ajustée
  // pour faire passer un test.
  it('7 — suppression et audit dans une seule transaction', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(0);
    prisma.noteEtudiant.delete.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.remove(NOTE_ID, acteurId);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('8 — UUID transmis sans modification (findUnique puis delete)', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(0);
    prisma.noteEtudiant.delete.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.remove(NOTE_ID, acteurId);

    expect(prisma.noteEtudiant.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: NOTE_ID } }),
    );
    expect(prisma.noteEtudiant.delete).toHaveBeenCalledWith({ where: { id: NOTE_ID } });
  });

  it('9 — conflit : delete() jamais appelé (renfort explicite du test 3)', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(1);

    await expect(service.remove(NOTE_ID, acteurId)).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.noteEtudiant.delete).not.toHaveBeenCalled();
  });

  it('10 — ordre logique find → count → delete', async () => {
    const order: string[] = [];
    prisma.noteEtudiant.findUnique.mockImplementation(async () => {
      order.push('find');
      return makeCreatedRow({ id: NOTE_ID });
    });
    prisma.noteEtudiantHistory.count.mockImplementation(async () => {
      order.push('count');
      return 0;
    });
    prisma.noteEtudiant.delete.mockImplementation(async () => {
      order.push('delete');
      return makeCreatedRow({ id: NOTE_ID });
    });

    await service.remove(NOTE_ID, acteurId);

    expect(order).toEqual(['find', 'count', 'delete']);
  });

  it('11 — aucune suppression de NoteEtudiantHistory (delete/deleteMany jamais appelés)', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(0);
    prisma.noteEtudiant.delete.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    await service.remove(NOTE_ID, acteurId);

    expect(prisma.noteEtudiantHistory.delete).not.toHaveBeenCalled();
    expect(prisma.noteEtudiantHistory.deleteMany).not.toHaveBeenCalled();
  });

  it('12 — retour void (aucune valeur métier)', async () => {
    prisma.noteEtudiant.findUnique.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));
    prisma.noteEtudiantHistory.count.mockResolvedValue(0);
    prisma.noteEtudiant.delete.mockResolvedValue(makeCreatedRow({ id: NOTE_ID }));

    const result = await service.remove(NOTE_ID, acteurId);

    expect(result).toBeUndefined();
  });
});
