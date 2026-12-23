import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { makePerimetre } from '../../../test/perimetre-test';
import { AuditService } from '../../common/audit/audit.service';
import { SectionAcademiqueService } from './section-academique.service';

interface PrismaMock {
  sectionAcademique: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    count: jest.Mock;
  };
  departement: { findUnique: jest.Mock };
  personnel: { findUnique: jest.Mock };
  filiere: { count: jest.Mock };
  auditLog: { create: jest.Mock };
  /** Transaction interactive : exécute le callback avec `tx`. */
  $transaction: jest.Mock;
}

const DEPARTEMENT_ID = '11111111-1111-4111-8111-111111111111';
const AUTRE_DEPARTEMENT_ID = '99999999-9999-4999-8999-999999999999';
const SECTION_ID = '22222222-2222-4222-8222-222222222222';
const PERSONNEL_ID = '33333333-3333-4333-8333-333333333333';

const ADMIN = { id: 'admin-1', roles: ['ADMIN'] };
const CHEF_DEPARTEMENT = { id: 'chef-1', roles: ['CHEF_DEPARTEMENT'] };
const CHEF_SECTION = { id: 'cs-1', roles: ['CHEF_SECTION'] };
const PAGE_DEFAUT = { page: 1, limit: 20 };
const acteurId = 'acteur-1';

function ligne(overrides: Record<string, unknown> = {}) {
  return {
    id: SECTION_ID,
    code: 'SEC-TEST-01',
    libelle: 'Section de test',
    departementId: DEPARTEMENT_ID,
    operationnelle: true,
    chefSectionId: null,
    actif: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    departement: { id: DEPARTEMENT_ID, code: 'DEP-TEST', nom: 'Département de test' },
    chefSection: null,
    ...overrides,
  };
}

function erreurUnicite() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.22.0',
    meta: { target: ['code'] },
  });
}

describe('SectionAcademiqueService', () => {
  let prisma: PrismaMock;
  let tx: PrismaMock;
  let audit: AuditService;
  let service: SectionAcademiqueService;

  function construire(perimetre = makePerimetre({ sectionIds: [SECTION_ID] })) {
    service = new SectionAcademiqueService(prisma as never, audit, perimetre);
  }

  beforeEach(() => {
    const client = (): PrismaMock => ({
      sectionAcademique: {
        findMany: jest.fn().mockResolvedValue([ligne()]),
        // Par id : la section ; par code : aucune (code libre).
        findUnique: jest.fn(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where.id ? ligne() : null),
        ),
        create: jest.fn().mockResolvedValue(ligne()),
        update: jest.fn().mockResolvedValue(ligne()),
        count: jest.fn().mockResolvedValue(1),
      },
      departement: { findUnique: jest.fn().mockResolvedValue({ id: DEPARTEMENT_ID }) },
      personnel: { findUnique: jest.fn().mockResolvedValue({ id: PERSONNEL_ID, actif: true }) },
      filiere: { count: jest.fn().mockResolvedValue(0) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn(),
    });
    prisma = client();
    // `tx` : objet distinct de `prisma` (mêmes fonctions simulées), pour prouver
    // que l'audit est écrit avec le client de la transaction et non hors d'elle.
    tx = { ...prisma };
    prisma.$transaction.mockImplementation((callback: (t: unknown) => unknown) => callback(tx));
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    construire();
  });

  function dernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1];
  }

  // ── Lecture et périmètre ──────────────────────────────────────────────────

  describe('lecture', () => {
    it('findAll ADMIN : filtres département, operationnelle, actif et recherche ; même where pour le comptage', async () => {
      const result = await service.findAll(
        {
          ...PAGE_DEFAUT,
          departementId: DEPARTEMENT_ID,
          operationnelle: false,
          actif: true,
          q: 'test',
        },
        ADMIN,
      );

      const where = prisma.sectionAcademique.findMany.mock.calls[0][0].where;
      expect(where).toEqual({
        departementId: DEPARTEMENT_ID,
        operationnelle: false,
        actif: true,
        OR: [
          { code: { contains: 'test', mode: 'insensitive' } },
          { libelle: { contains: 'test', mode: 'insensitive' } },
        ],
      });
      expect(prisma.sectionAcademique.count).toHaveBeenCalledWith({ where });
      expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
      expect(result.data[0]).toEqual({
        id: SECTION_ID,
        code: 'SEC-TEST-01',
        libelle: 'Section de test',
        departement: { id: DEPARTEMENT_ID, code: 'DEP-TEST', nom: 'Département de test' },
        operationnelle: true,
        chefSection: null,
        actif: true,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      });
    });

    it.each([
      ['CHEF_DEPARTEMENT', CHEF_DEPARTEMENT],
      ['CHEF_SECTION', CHEF_SECTION],
      ['SECRETAIRE_DEPARTEMENT', { id: 'sd-1', roles: ['SECRETAIRE_DEPARTEMENT'] }],
    ])('findAll %s : restreint dans la requête aux sections du périmètre', async (_role, user) => {
      prisma.sectionAcademique.count.mockResolvedValue(3);

      const result = await service.findAll({ page: 2, limit: 2, actif: true }, user);

      const appel = prisma.sectionAcademique.findMany.mock.calls[0][0];
      expect(appel.where).toEqual({
        departementId: undefined,
        operationnelle: undefined,
        actif: true,
        AND: [{ id: { in: [SECTION_ID] } }],
      });
      expect(appel).toMatchObject({ skip: 2, take: 2 });
      // Pagination cohérente : le total est compté avec le même filtre.
      expect(prisma.sectionAcademique.count).toHaveBeenCalledWith({ where: appel.where });
      expect(result.meta).toEqual({ total: 3, page: 2, limit: 2, totalPages: 2 });
    });

    it('findAll chef sans rattachement : filtre sur une liste vide (rien), jamais de repli sur tout', async () => {
      construire(makePerimetre({}));

      await service.findAll({ ...PAGE_DEFAUT }, CHEF_DEPARTEMENT);

      expect(prisma.sectionAcademique.findMany.mock.calls[0][0].where.AND).toEqual([
        { id: { in: [] } },
      ]);
    });

    it('findOne dans le périmètre : restriction ajoutée au where unique', async () => {
      const result = await service.findOne(SECTION_ID, CHEF_SECTION);

      expect(prisma.sectionAcademique.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: SECTION_ID, AND: [{ id: { in: [SECTION_ID] } }] } }),
      );
      expect(result.id).toBe(SECTION_ID);
    });

    it('findOne hors périmètre : 404 (existence non révélée)', async () => {
      construire(makePerimetre({ sectionIds: ['autre-section'] }));
      prisma.sectionAcademique.findUnique.mockResolvedValue(null);

      await expect(service.findOne(SECTION_ID, CHEF_SECTION)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('findOne ADMIN : aucune restriction', async () => {
      await service.findOne(SECTION_ID, ADMIN);

      expect(prisma.sectionAcademique.findUnique.mock.calls[0][0].where).toEqual({ id: SECTION_ID });
    });

    it('chef de section renvoyé avec son nom, sans autre donnée de la fiche', async () => {
      prisma.sectionAcademique.findUnique.mockResolvedValue(
        ligne({
          chefSectionId: PERSONNEL_ID,
          chefSection: { id: PERSONNEL_ID, utilisateur: { nom: 'Nom', prenom: 'Prénom' } },
        }),
      );

      const result = await service.findOne(SECTION_ID, ADMIN);

      expect(result.chefSection).toEqual({ id: PERSONNEL_ID, nom: 'Nom', prenom: 'Prénom' });
      const select = prisma.sectionAcademique.findUnique.mock.calls[0][0].select;
      expect(select.chefSection).toEqual({
        select: { id: true, utilisateur: { select: { nom: true, prenom: true } } },
      });
    });
  });

  // ── Création ──────────────────────────────────────────────────────────────

  describe('create', () => {
    const dto = { code: 'SEC-TEST-01', libelle: 'Section de test', departementId: DEPARTEMENT_ID };

    it('crée une section opérationnelle par défaut, audit CREATE dans la transaction', async () => {
      await service.create(dto, acteurId);

      expect(prisma.sectionAcademique.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { ...dto, operationnelle: true },
        }),
      );
      const [client, entree] = dernierAudit();
      expect(client).toBe(tx);
      expect(entree).toEqual({
        action: 'CREATE',
        entity: 'SectionAcademique',
        entityId: SECTION_ID,
        actorId: acteurId,
        details: {
          code: 'SEC-TEST-01',
          libelle: 'Section de test',
          departementId: DEPARTEMENT_ID,
          operationnelle: true,
        },
      });
    });

    it('409 si le code est déjà utilisé, sans écriture', async () => {
      prisma.sectionAcademique.findUnique.mockResolvedValue({ id: 'autre' });

      await expect(service.create(dto, acteurId)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.sectionAcademique.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('409 aussi sur une violation d\'unicité concurrente (P2002)', async () => {
      prisma.sectionAcademique.create.mockRejectedValue(erreurUnicite());

      await expect(service.create(dto, acteurId)).rejects.toBeInstanceOf(ConflictException);
    });

    it('404 si le département est introuvable', async () => {
      prisma.departement.findUnique.mockResolvedValue(null);

      await expect(service.create(dto, acteurId)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.sectionAcademique.create).not.toHaveBeenCalled();
    });

    it('un échec de l\'audit fait échouer la création (même transaction)', async () => {
      prisma.auditLog.create.mockRejectedValue(new Error('audit indisponible'));

      await expect(service.create(dto, acteurId)).rejects.toThrow('audit indisponible');
    });
  });

  // ── Modification et désactivation ─────────────────────────────────────────

  describe('update', () => {
    it('audit UPDATE avec l\'avant et l\'après des seuls champs fournis, dans la transaction', async () => {
      prisma.sectionAcademique.update.mockResolvedValue(ligne({ libelle: 'Nouveau libellé' }));

      const result = await service.update(SECTION_ID, { libelle: 'Nouveau libellé' }, acteurId);

      expect(result.libelle).toBe('Nouveau libellé');
      const [client, entree] = dernierAudit();
      expect(client).toBe(tx);
      expect(entree).toMatchObject({
        action: 'UPDATE',
        entity: 'SectionAcademique',
        entityId: SECTION_ID,
        details: {
          champsModifies: ['libelle'],
          avant: { libelle: 'Section de test' },
          apres: { libelle: 'Nouveau libellé' },
        },
      });
    });

    it('désactivation (actif: false) : aucune suppression, opération DESACTIVATION journalisée', async () => {
      await service.update(SECTION_ID, { actif: false }, acteurId);

      expect(prisma.sectionAcademique.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ actif: false }) }),
      );
      expect(dernierAudit()[1].details).toMatchObject({
        operation: 'DESACTIVATION',
        avant: { actif: true },
        apres: { actif: false },
      });
    });

    it('réactivation : opération REACTIVATION', async () => {
      prisma.sectionAcademique.findUnique.mockResolvedValue(ligne({ actif: false }));

      await service.update(SECTION_ID, { actif: true }, acteurId);

      expect(dernierAudit()[1].details.operation).toBe('REACTIVATION');
    });

    it('corps vide : ni écriture ni audit', async () => {
      await service.update(SECTION_ID, {}, acteurId);

      expect(prisma.sectionAcademique.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('409 sur un code déjà pris par une autre section', async () => {
      prisma.sectionAcademique.findUnique.mockImplementation(({ where }: { where: { id?: string } }) =>
        Promise.resolve(where.id ? ligne() : { id: 'autre' }),
      );

      await expect(service.update(SECTION_ID, { code: 'SEC-PRISE' }, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('changement de département refusé (409) si des filières sont rattachées', async () => {
      prisma.filiere.count.mockResolvedValue(2);

      await expect(
        service.update(SECTION_ID, { departementId: AUTRE_DEPARTEMENT_ID }, acteurId),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.filiere.count).toHaveBeenCalledWith({ where: { sectionId: SECTION_ID } });
      expect(prisma.sectionAcademique.update).not.toHaveBeenCalled();
    });

    it('changement de département accepté sans filière rattachée', async () => {
      await service.update(SECTION_ID, { departementId: AUTRE_DEPARTEMENT_ID }, acteurId);

      expect(prisma.sectionAcademique.update).toHaveBeenCalled();
    });

    it('404 si la section est introuvable', async () => {
      prisma.sectionAcademique.findUnique.mockResolvedValue(null);

      await expect(service.update('absente', { libelle: 'x' }, acteurId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  // ── Chef de section ───────────────────────────────────────────────────────

  describe('désignation et retrait du chef de section', () => {
    it('désigne une fiche active : écriture et audit dans la même transaction', async () => {
      prisma.sectionAcademique.update.mockResolvedValue(ligne({ chefSectionId: PERSONNEL_ID }));

      await service.designerChef(SECTION_ID, PERSONNEL_ID, acteurId);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      // Contrôle de la fiche lu par le client de transaction.
      expect(tx.personnel.findUnique).toHaveBeenCalledWith({
        where: { id: PERSONNEL_ID },
        select: { id: true, actif: true },
      });
      expect(prisma.sectionAcademique.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { chefSectionId: PERSONNEL_ID } }),
      );
      const [client, entree] = dernierAudit();
      expect(client).toBe(tx);
      expect(entree.details).toEqual({
        operation: 'DESIGNATION_CHEF_SECTION',
        champsModifies: ['chefSectionId'],
        avant: { chefSectionId: null },
        apres: { chefSectionId: PERSONNEL_ID },
      });
    });

    it('fiche du personnel désactivée : 409, aucune écriture', async () => {
      prisma.personnel.findUnique.mockResolvedValue({ id: PERSONNEL_ID, actif: false });

      await expect(service.designerChef(SECTION_ID, PERSONNEL_ID, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.sectionAcademique.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('fiche du personnel introuvable : 404', async () => {
      prisma.personnel.findUnique.mockResolvedValue(null);

      await expect(service.designerChef(SECTION_ID, PERSONNEL_ID, acteurId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('section désactivée : 409', async () => {
      prisma.sectionAcademique.findUnique.mockResolvedValue(ligne({ actif: false }));

      await expect(service.designerChef(SECTION_ID, PERSONNEL_ID, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.personnel.findUnique).not.toHaveBeenCalled();
    });

    it('section introuvable : 404', async () => {
      prisma.sectionAcademique.findUnique.mockResolvedValue(null);

      await expect(service.designerChef('absente', PERSONNEL_ID, acteurId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('même chef déjà désigné : ni écriture ni audit', async () => {
      prisma.sectionAcademique.findUnique.mockResolvedValue(ligne({ chefSectionId: PERSONNEL_ID }));

      await service.designerChef(SECTION_ID, PERSONNEL_ID, acteurId);

      expect(prisma.sectionAcademique.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('retrait : chef remis à null, audit RETRAIT_CHEF_SECTION dans la transaction', async () => {
      prisma.sectionAcademique.findUnique.mockResolvedValue(ligne({ chefSectionId: PERSONNEL_ID }));

      await service.retirerChef(SECTION_ID, acteurId);

      expect(prisma.sectionAcademique.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { chefSectionId: null } }),
      );
      const [client, entree] = dernierAudit();
      expect(client).toBe(tx);
      expect(entree.details).toEqual({
        operation: 'RETRAIT_CHEF_SECTION',
        champsModifies: ['chefSectionId'],
        avant: { chefSectionId: PERSONNEL_ID },
        apres: { chefSectionId: null },
      });
    });

    it('retrait sans chef désigné : ni écriture ni audit', async () => {
      await service.retirerChef(SECTION_ID, acteurId);

      expect(prisma.sectionAcademique.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
