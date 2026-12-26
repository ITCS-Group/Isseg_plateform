import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  DecisionCircuitNotes,
  EtapeCircuitNotes,
  Prisma,
  SessionNotes,
  StatutValidation,
} from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { LotNotesService } from './lot-notes.service';
import { makePerimetre } from '../../../test/perimetre-test';
import type { DecideursCircuitNotesService } from './decideurs-circuit-notes.service';

/** Décideurs non sollicités par les lectures testées ici (N-03). */
const DECIDEURS_INUTILISES = {} as DecideursCircuitNotesService;

// ── Mock Prisma ───────────────────────────────────────────────────────────────
interface PrismaMock {
  coursClasse: { findUnique: jest.Mock };
  anneeUniversitaire: { findUnique: jest.Mock };
  enseignant: { findFirst: jest.Mock };
  lotNotes: {
    findUnique: jest.Mock;
    findFirst: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
  };
  auditLog: { create: jest.Mock };
  /** Transaction interactive : le callback reçoit le mock lui-même. */
  $transaction: jest.Mock;
}

const COURS_CLASSE_ID = '11111111-1111-4111-8111-111111111111';
const ANNEE_ID = '22222222-2222-4222-8222-222222222222';
const LOT_ID = '33333333-3333-4333-8333-333333333333';
const DEPARTEMENT_ID = '44444444-4444-4444-8444-444444444444';
const TEACHER_USER_ID = 'user-teacher-1';
const ENSEIGNANT_ID = 'ens-1';

const TEACHER = { id: TEACHER_USER_ID, roles: ['ENSEIGNANT'] };
const OTHER_TEACHER = { id: 'user-teacher-2', roles: ['ENSEIGNANT'] };
const ADMIN = { id: 'admin-1', roles: ['ADMIN'] };

const PAGE_DEFAUT = { page: 1, limit: 20 };

function makeCoursClasse(
  overrides: { statutValidation?: StatutValidation; enseignantUserId?: string } = {},
) {
  const { statutValidation = StatutValidation.APPROUVE, enseignantUserId = TEACHER_USER_ID } =
    overrides;
  return {
    id: COURS_CLASSE_ID,
    cours: {
      statutValidation,
      enseignant: { personnel: { userId: enseignantUserId } },
    },
  };
}

function makeLotRow(overrides: Record<string, unknown> = {}) {
  return {
    id: LOT_ID,
    coursClasseId: COURS_CLASSE_ID,
    anneeId: ANNEE_ID,
    session: SessionNotes.NORMALE,
    etapeCourante: EtapeCircuitNotes.SAISIE_ENSEIGNANT,
    version: 1,
    publieLe: null,
    createdAt: new Date('2026-12-19T10:00:00.000Z'),
    updatedAt: new Date('2026-12-19T10:00:00.000Z'),
    coursClasse: {
      cours: { codeCours: 'SEDU-L3-S1-101', titre: 'Psychologie de l’Éducation' },
      classe: { codeClasse: 'L3-SE-A', libelle: 'Licence 3 Section A' },
    },
    anneeUniversitaire: { libelle: '2026-2027' },
    presentations: [],
    ...overrides,
  };
}

const LOT_DTO = {
  id: LOT_ID,
  coursClasseId: COURS_CLASSE_ID,
  anneeId: ANNEE_ID,
  session: SessionNotes.NORMALE,
  etapeCourante: EtapeCircuitNotes.SAISIE_ENSEIGNANT,
  version: 1,
  publieLe: null,
  createdAt: new Date('2026-12-19T10:00:00.000Z'),
  updatedAt: new Date('2026-12-19T10:00:00.000Z'),
  coursCode: 'SEDU-L3-S1-101',
  coursTitre: 'Psychologie de l’Éducation',
  classeCode: 'L3-SE-A',
  classeLibelle: 'Licence 3 Section A',
  anneeLibelle: '2026-2027',
  presentation: null,
};

function p2002() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.22.0',
  });
}

describe('LotNotesService', () => {
  let service: LotNotesService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      coursClasse: { findUnique: jest.fn() },
      anneeUniversitaire: { findUnique: jest.fn() },
      enseignant: { findFirst: jest.fn() },
      lotNotes: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new LotNotesService(prisma as never, audit, makePerimetre({}), DECIDEURS_INUTILISES);
  });

  // ── Création ────────────────────────────────────────────────────────────────

  describe('create', () => {
    const dto = { coursClasseId: COURS_CLASSE_ID, anneeId: ANNEE_ID };

    function arrangerCreationPossible() {
      prisma.coursClasse.findUnique.mockResolvedValue(makeCoursClasse());
      prisma.anneeUniversitaire.findUnique.mockResolvedValue({ id: ANNEE_ID });
      prisma.lotNotes.findUnique.mockResolvedValue(null);
      prisma.lotNotes.create.mockResolvedValue(makeLotRow());
    }

    it('crée le lot à l’étape SAISIE_ENSEIGNANT, session NORMALE par défaut, pour l’enseignant titulaire', async () => {
      arrangerCreationPossible();

      const result = await service.create(dto, TEACHER);

      expect(prisma.lotNotes.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            coursClasseId: COURS_CLASSE_ID,
            anneeId: ANNEE_ID,
            session: SessionNotes.NORMALE,
            etapeCourante: EtapeCircuitNotes.SAISIE_ENSEIGNANT,
          },
        }),
      );
      expect(result).toEqual(LOT_DTO);
    });

    it('vérifie l’unicité sur (cours-classe, année, session) avec la session demandée', async () => {
      arrangerCreationPossible();
      prisma.lotNotes.create.mockResolvedValue(makeLotRow({ session: SessionNotes.RATTRAPAGE }));

      const result = await service.create({ ...dto, session: SessionNotes.RATTRAPAGE }, TEACHER);

      expect(prisma.lotNotes.findUnique).toHaveBeenCalledWith({
        where: {
          coursClasseId_anneeId_session: {
            coursClasseId: COURS_CLASSE_ID,
            anneeId: ANNEE_ID,
            session: SessionNotes.RATTRAPAGE,
          },
        },
        select: { id: true },
      });
      expect(prisma.lotNotes.create.mock.calls[0][0].data.session).toBe(SessionNotes.RATTRAPAGE);
      expect(result.session).toBe(SessionNotes.RATTRAPAGE);
    });

    it('journalise la création dans la même transaction (tx), sans donnée de note', async () => {
      arrangerCreationPossible();

      await service.create(dto, TEACHER);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      // Le mock de transaction passe le mock lui-même comme `tx`.
      expect(audit.record).toHaveBeenCalledWith(prisma, {
        action: 'CREATE',
        entity: 'LotNotes',
        entityId: LOT_ID,
        actorId: TEACHER_USER_ID,
        details: {
          coursClasseId: COURS_CLASSE_ID,
          anneeId: ANNEE_ID,
          session: SessionNotes.NORMALE,
          etapeCourante: EtapeCircuitNotes.SAISIE_ENSEIGNANT,
        },
      });
      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    });

    it('un échec de l’audit fait échouer la création (aucune création sans trace)', async () => {
      arrangerCreationPossible();
      prisma.auditLog.create.mockRejectedValue(new Error('audit indisponible'));

      await expect(service.create(dto, TEACHER)).rejects.toThrow('audit indisponible');
    });

    it('CoursClasse introuvable → 404, rien n’est créé ni journalisé', async () => {
      prisma.coursClasse.findUnique.mockResolvedValue(null);

      await expect(service.create(dto, TEACHER)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.lotNotes.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('année universitaire introuvable → 404', async () => {
      prisma.coursClasse.findUnique.mockResolvedValue(makeCoursClasse());
      prisma.anneeUniversitaire.findUnique.mockResolvedValue(null);

      await expect(service.create(dto, TEACHER)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.lotNotes.create).not.toHaveBeenCalled();
    });

    it('ENSEIGNANT non titulaire du cours → 403', async () => {
      arrangerCreationPossible();

      await expect(service.create(dto, OTHER_TEACHER)).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.lotNotes.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('ADMIN est dispensé de la vérification de titularité', async () => {
      arrangerCreationPossible();

      await service.create(dto, ADMIN);

      expect(prisma.lotNotes.create).toHaveBeenCalledTimes(1);
      expect(audit.record).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ actorId: ADMIN.id }),
      );
    });

    it('DGA_ETUDES n’est PAS dispensé (séparation des rôles : il valide, il ne crée pas)', async () => {
      arrangerCreationPossible();

      await expect(
        service.create(dto, { id: 'dga-1', roles: ['DGA_ETUDES'] }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('cours non approuvé → 409', async () => {
      arrangerCreationPossible();
      prisma.coursClasse.findUnique.mockResolvedValue(
        makeCoursClasse({ statutValidation: StatutValidation.EN_ATTENTE }),
      );

      await expect(service.create(dto, TEACHER)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.lotNotes.create).not.toHaveBeenCalled();
    });

    it('lot déjà existant → 409 avec l’identifiant du lot existant', async () => {
      arrangerCreationPossible();
      prisma.lotNotes.findUnique.mockResolvedValue({ id: 'lot-existant' });

      const erreur = await service.create(dto, TEACHER).catch((e: unknown) => e);

      expect(erreur).toBeInstanceOf(ConflictException);
      expect((erreur as ConflictException).message).toContain('lot-existant');
      expect(prisma.lotNotes.create).not.toHaveBeenCalled();
    });

    it('création concurrente (P2002 sur la contrainte unique) → 409', async () => {
      arrangerCreationPossible();
      prisma.lotNotes.create.mockRejectedValue(p2002());

      await expect(service.create(dto, TEACHER)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  // ── Liste ───────────────────────────────────────────────────────────────────

  describe('findAll', () => {
    beforeEach(() => {
      prisma.lotNotes.findMany.mockResolvedValue([makeLotRow()]);
      prisma.lotNotes.count.mockResolvedValue(1);
    });

    it('ADMIN sans filtre : aucune restriction, pagination appliquée', async () => {
      const result = await service.findAll({ page: 2, limit: 10 }, ADMIN);

      const args = prisma.lotNotes.findMany.mock.calls[0][0];
      expect(args.where).toEqual({
        etapeCourante: undefined,
        coursClasseId: undefined,
        anneeId: undefined,
        session: undefined,
      });
      expect(args.skip).toBe(10);
      expect(args.take).toBe(10);
      expect(prisma.lotNotes.count).toHaveBeenCalledWith({ where: args.where });
      expect(prisma.enseignant.findFirst).not.toHaveBeenCalled();
      expect(result.data).toEqual([LOT_DTO]);
    });

    it('calcule totalPages à partir du total', async () => {
      prisma.lotNotes.count.mockResolvedValue(45);

      const result = await service.findAll({ page: 1, limit: 20 }, ADMIN);

      expect(result.meta).toEqual({ total: 45, page: 1, limit: 20, totalPages: 3 });
    });

    it('applique les filtres étape, cours-classe, année, session et département', async () => {
      await service.findAll(
        {
          ...PAGE_DEFAUT,
          etape: EtapeCircuitNotes.CONSEIL_DEPARTEMENT,
          coursClasseId: COURS_CLASSE_ID,
          anneeId: ANNEE_ID,
          session: SessionNotes.RATTRAPAGE,
          departementId: DEPARTEMENT_ID,
        },
        { id: 'dga-1', roles: ['DGA_ETUDES'] },
      );

      expect(prisma.lotNotes.findMany.mock.calls[0][0].where).toEqual({
        etapeCourante: EtapeCircuitNotes.CONSEIL_DEPARTEMENT,
        coursClasseId: COURS_CLASSE_ID,
        anneeId: ANNEE_ID,
        session: SessionNotes.RATTRAPAGE,
        coursClasse: { classe: { filiere: { departementId: DEPARTEMENT_ID } } },
      });
    });

    it.each(['DGA_ETUDES', 'DIRECTEUR_GENERAL'])(
      '%s voit tous les lots (aucune restriction enseignant)',
      async (role) => {
        await service.findAll(PAGE_DEFAUT, { id: 'u-1', roles: [role] });

        expect(prisma.enseignant.findFirst).not.toHaveBeenCalled();
        expect(prisma.lotNotes.findMany.mock.calls[0][0].where.coursClasse).toBeUndefined();
      },
    );

    it('ENSEIGNANT : restreint de force aux lots de ses cours', async () => {
      prisma.enseignant.findFirst.mockResolvedValue({ id: ENSEIGNANT_ID });

      await service.findAll(PAGE_DEFAUT, TEACHER);

      expect(prisma.enseignant.findFirst).toHaveBeenCalledWith({
        where: { personnel: { userId: TEACHER_USER_ID } },
        select: { id: true },
      });
      expect(prisma.lotNotes.findMany.mock.calls[0][0].where.coursClasse).toEqual({
        cours: { enseignantId: ENSEIGNANT_ID },
      });
    });

    it('ENSEIGNANT : la restriction se combine avec le filtre département', async () => {
      prisma.enseignant.findFirst.mockResolvedValue({ id: ENSEIGNANT_ID });

      await service.findAll({ ...PAGE_DEFAUT, departementId: DEPARTEMENT_ID }, TEACHER);

      expect(prisma.lotNotes.findMany.mock.calls[0][0].where.coursClasse).toEqual({
        cours: { enseignantId: ENSEIGNANT_ID },
        classe: { filiere: { departementId: DEPARTEMENT_ID } },
      });
    });

    it('ENSEIGNANT sans fiche Enseignant : liste vide, aucune requête sur les lots', async () => {
      prisma.enseignant.findFirst.mockResolvedValue(null);

      const result = await service.findAll(PAGE_DEFAUT, TEACHER);

      expect(result).toEqual({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } });
      expect(prisma.lotNotes.findMany).not.toHaveBeenCalled();
    });

    it('n’écrit aucune entrée d’audit (un lot ne contient aucune note)', async () => {
      await service.findAll(PAGE_DEFAUT, ADMIN);

      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  // ── Détail ──────────────────────────────────────────────────────────────────

  describe('findOne', () => {
    const decisionRow = {
      id: 'dec-1',
      etape: EtapeCircuitNotes.SECTION,
      decision: DecisionCircuitNotes.RENVOYE,
      etapeResultante: EtapeCircuitNotes.SAISIE_ENSEIGNANT,
      approbateurId: 'user-section-1',
      motif: 'Notes de TP manquantes',
      decidedAt: new Date('2026-12-20T09:00:00.000Z'),
      approbateur: { nom: 'CAMARA', prenom: 'Aïssatou' },
    };

    it('renvoie le lot avec l’historique des décisions (approbateur, date, motif)', async () => {
      prisma.lotNotes.findFirst.mockResolvedValue(makeLotRow({ decisions: [decisionRow] }));

      const result = await service.findOne(LOT_ID, ADMIN);

      expect(result).toEqual({
        ...LOT_DTO,
        decisions: [
          {
            id: 'dec-1',
            etape: EtapeCircuitNotes.SECTION,
            decision: DecisionCircuitNotes.RENVOYE,
            etapeResultante: EtapeCircuitNotes.SAISIE_ENSEIGNANT,
            approbateurId: 'user-section-1',
            approbateurNom: 'CAMARA',
            approbateurPrenom: 'Aïssatou',
            motif: 'Notes de TP manquantes',
            decidedAt: new Date('2026-12-20T09:00:00.000Z'),
          },
        ],
      });
    });

    it('trie l’historique du plus ancien au plus récent', async () => {
      prisma.lotNotes.findFirst.mockResolvedValue(makeLotRow({ decisions: [] }));

      await service.findOne(LOT_ID, ADMIN);

      const args = prisma.lotNotes.findFirst.mock.calls[0][0];
      expect(args.where).toEqual({ id: LOT_ID });
      expect(args.select.decisions.orderBy).toEqual({ decidedAt: 'asc' });
    });

    it('lot introuvable → 404', async () => {
      prisma.lotNotes.findFirst.mockResolvedValue(null);

      await expect(service.findOne(LOT_ID, ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('ENSEIGNANT : la recherche est restreinte à ses cours (lot d’un collègue → 404)', async () => {
      prisma.enseignant.findFirst.mockResolvedValue({ id: ENSEIGNANT_ID });
      prisma.lotNotes.findFirst.mockResolvedValue(null);

      await expect(service.findOne(LOT_ID, TEACHER)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.lotNotes.findFirst.mock.calls[0][0].where).toEqual({
        id: LOT_ID,
        coursClasse: { cours: { enseignantId: ENSEIGNANT_ID } },
      });
    });

    it('ENSEIGNANT sans fiche Enseignant → 404 sans requête sur les lots', async () => {
      prisma.enseignant.findFirst.mockResolvedValue(null);

      await expect(service.findOne(LOT_ID, TEACHER)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.lotNotes.findFirst).not.toHaveBeenCalled();
    });

    it('n’écrit aucune entrée d’audit', async () => {
      prisma.lotNotes.findFirst.mockResolvedValue(makeLotRow({ decisions: [] }));

      await service.findOne(LOT_ID, ADMIN);

      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  // ── Résumé dans le périmètre, rôles sans restriction fournis (N-04) ─────────
  describe('findResumeDansPerimetre', () => {
    const ROLES_DEPOT = ['ADMIN', 'SCOLARITE'];

    it('rôle sans restriction fourni par l’appelant (SCOLARITE) : aucun filtre, date de publication', async () => {
      const publieLe = new Date('2026-12-22T15:00:00.000Z');
      prisma.lotNotes.findFirst.mockResolvedValue(
        makeLotRow({ etapeCourante: EtapeCircuitNotes.PUBLIE, publieLe }),
      );

      const result = await service.findResumeDansPerimetre(LOT_ID, { id: 's', roles: ['SCOLARITE'] }, ROLES_DEPOT);

      expect(result).toEqual({ ...LOT_DTO, etapeCourante: EtapeCircuitNotes.PUBLIE, publieLe });
      const args = prisma.lotNotes.findFirst.mock.calls[0][0];
      expect(args.where).toEqual({ id: LOT_ID });
      expect(args.select.decisions).toBeUndefined();
      expect(args.select.publieLe).toBe(true);
    });

    it('rôle à périmètre : restreint aux filières de son périmètre ; hors périmètre → 404', async () => {
      service = new LotNotesService(
        prisma as never,
        audit,
        makePerimetre({ filiereIds: ['fil-1'] }),
        DECIDEURS_INUTILISES,
      );
      prisma.lotNotes.findFirst.mockResolvedValue(null);

      await expect(
        service.findResumeDansPerimetre(LOT_ID, { id: 'sd', roles: ['SECRETAIRE_DEPARTEMENT'] }, ROLES_DEPOT),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.lotNotes.findFirst.mock.calls[0][0].where).toEqual({
        id: LOT_ID,
        coursClasse: { OR: [{ classe: { filiereId: { in: ['fil-1'] } } }] },
      });
    });
  });

  describe('findPubliesDansPerimetre', () => {
    const ROLES_DEPOT = ['ADMIN', 'SCOLARITE'];

    beforeEach(() => {
      prisma.lotNotes.findMany.mockResolvedValue([]);
      prisma.lotNotes.count.mockResolvedValue(0);
    });

    it('rôle sans restriction : lots publiés seulement, derniers publiés d’abord, paginés', async () => {
      prisma.lotNotes.count.mockResolvedValue(41);
      const r = await service.findPubliesDansPerimetre(
        { page: 2, limit: 20 },
        { id: 's', roles: ['SCOLARITE'] },
        ROLES_DEPOT,
      );
      expect(r.meta).toEqual({ total: 41, page: 2, limit: 20, totalPages: 3 });
      const args = prisma.lotNotes.findMany.mock.calls[0][0];
      expect(args.where).toEqual({ etapeCourante: EtapeCircuitNotes.PUBLIE });
      expect(args.orderBy).toEqual([{ publieLe: 'desc' }, { id: 'asc' }]);
      expect([args.skip, args.take]).toEqual([20, 20]);
    });

    it('la recherche et les filtres s’ajoutent au périmètre, sans le remplacer', async () => {
      service = new LotNotesService(
        prisma as never,
        audit,
        makePerimetre({ filiereIds: ['fil-1'] }),
        DECIDEURS_INUTILISES,
      );
      await service.findPubliesDansPerimetre(
        { ...PAGE_DEFAUT, anneeId: ANNEE_ID, session: SessionNotes.NORMALE, q: 'psycho' },
        { id: 'sd', roles: ['SECRETAIRE_DEPARTEMENT'] },
        ROLES_DEPOT,
      );
      const { where } = prisma.lotNotes.findMany.mock.calls[0][0];
      expect(where).toMatchObject({
        etapeCourante: EtapeCircuitNotes.PUBLIE,
        anneeId: ANNEE_ID,
        session: SessionNotes.NORMALE,
        coursClasse: { OR: [{ classe: { filiereId: { in: ['fil-1'] } } }] },
      });
      expect(where.OR).toHaveLength(3);
      expect(prisma.lotNotes.count.mock.calls[0][0].where).toEqual(where);
    });

    it('ENSEIGNANT sans fiche Enseignant : liste vide, aucune requête sur les lots', async () => {
      prisma.enseignant.findFirst.mockResolvedValue(null);
      const r = await service.findPubliesDansPerimetre(PAGE_DEFAUT, TEACHER, ROLES_DEPOT);
      expect(r.data).toEqual([]);
      expect(prisma.lotNotes.findMany).not.toHaveBeenCalled();
    });
  });

  // ── Lots à décider et détail sans périmètre (N-03) ─────────────────────────
  describe('findADecider', () => {
    function avecDecideurs(filtre: unknown) {
      const decideurs = { filtreADecider: jest.fn().mockResolvedValue(filtre) };
      return {
        decideurs,
        service: new LotNotesService(
          prisma as never,
          audit,
          makePerimetre({}),
          decideurs as unknown as DecideursCircuitNotesService,
        ),
      };
    }

    it('applique le filtre des décideurs, plus anciens d’abord, paginé', async () => {
      const filtre = { OR: [{ etapeCourante: 'SECTION' }] };
      const { service: s, decideurs } = avecDecideurs(filtre);
      prisma.lotNotes.findMany.mockResolvedValue([makeLotRow()]);
      prisma.lotNotes.count.mockResolvedValue(21);

      const resultat = await s.findADecider({ page: 2, limit: 20 }, TEACHER);

      expect(decideurs.filtreADecider).toHaveBeenCalledWith(TEACHER);
      expect(prisma.lotNotes.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: filtre,
          orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
          skip: 20,
          take: 20,
        }),
      );
      expect(prisma.lotNotes.count).toHaveBeenCalledWith({ where: filtre });
      expect(resultat).toEqual({
        data: [LOT_DTO],
        meta: { total: 21, page: 2, limit: 20, totalPages: 2 },
      });
    });

    it('aucun lot décidable (filtre null) : liste vide sans requête', async () => {
      const { service: s } = avecDecideurs(null);
      await expect(s.findADecider(PAGE_DEFAUT, TEACHER)).resolves.toEqual({
        data: [],
        meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
      });
      expect(prisma.lotNotes.findMany).not.toHaveBeenCalled();
    });
  });

  describe('lireDetail', () => {
    it('lit le lot par son id, sans restriction de périmètre', async () => {
      prisma.lotNotes.findUnique.mockResolvedValue(makeLotRow({ decisions: [] }));

      await expect(service.lireDetail(LOT_ID)).resolves.toEqual({ ...LOT_DTO, decisions: [] });
      expect(prisma.lotNotes.findUnique.mock.calls[0][0].where).toEqual({ id: LOT_ID });
    });

    it('lot introuvable → 404', async () => {
      prisma.lotNotes.findUnique.mockResolvedValue(null);
      await expect(service.lireDetail(LOT_ID)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
