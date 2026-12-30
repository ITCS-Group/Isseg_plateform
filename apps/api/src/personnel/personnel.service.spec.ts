import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, StatutEmploi } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { PersonnelService } from './personnel.service';
import { makePerimetre } from '../../test/perimetre-test';

interface PrismaMock {
  personnel: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    count: jest.Mock;
  };
  utilisateur: { findUnique: jest.Mock };
  departement: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
  /** Transaction interactive : exécute le callback avec le mock lui-même comme `tx`. */
  $transaction: jest.Mock;
}

const DEPARTEMENT_ID = '11111111-1111-4111-8111-111111111111';
const UTILISATEUR_ID = '22222222-2222-4222-8222-222222222222';

/**
 * Ligne Prisma simulée. Elle porte volontairement un salaire, comme si la
 * sélection avait été élargie par erreur : la réponse ne doit jamais le
 * propager.
 */
const LIGNE = {
  id: 'pers-1',
  userId: UTILISATEUR_ID,
  matricule: 'PERS-2026-001',
  poste: 'Enseignant-chercheur',
  statutEmploi: StatutEmploi.FONCTIONNAIRE,
  dateEmbauche: new Date('2020-09-01T00:00:00.000Z'),
  departementId: DEPARTEMENT_ID,
  actif: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  utilisateur: { nom: 'Nom', prenom: 'Prénom' },
  departement: { id: DEPARTEMENT_ID, nom: 'Département de test' },
  enseignant: null,
  technicien: null,
  salaire: new Prisma.Decimal('1500000'),
};

const REPONSE = {
  id: 'pers-1',
  utilisateurId: UTILISATEUR_ID,
  nom: 'Nom',
  prenom: 'Prénom',
  matricule: 'PERS-2026-001',
  poste: 'Enseignant-chercheur',
  statutEmploi: StatutEmploi.FONCTIONNAIRE,
  departement: { id: DEPARTEMENT_ID, nom: 'Département de test' },
  enseignant: null,
  technicien: null,
  dateEmbauche: new Date('2020-09-01T00:00:00.000Z'),
  actif: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const CREATION = {
  utilisateurId: UTILISATEUR_ID,
  matricule: 'PERS-2026-001',
  poste: 'Enseignant-chercheur',
  statutEmploi: StatutEmploi.FONCTIONNAIRE,
  dateEmbauche: '2020-09-01',
  departementId: DEPARTEMENT_ID,
};

const PAGE_DEFAUT = { page: 1, limit: 20 };
/** Appelant sans restriction de périmètre (rôle ADMIN). */
const ADMIN = { id: 'admin-1', roles: ['ADMIN'] };
const acteurId = 'acteur-1';

function erreurUnicite(target: unknown) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.22.0',
    meta: { target },
  });
}

/** Aucune trace du salaire, à quelque profondeur que ce soit. */
function sansSalaire(valeur: unknown): void {
  const json = JSON.stringify(valeur);
  expect(json).not.toMatch(/salaire/i);
  expect(json).not.toContain('1500000');
}

describe('PersonnelService', () => {
  let service: PersonnelService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      personnel: {
        findMany: jest.fn().mockResolvedValue([LIGNE]),
        // Par id : la fiche ; par matricule : aucune fiche (matricule libre).
        findUnique: jest.fn(({ where }: { where: { id?: string } }) =>
          Promise.resolve(where.id ? LIGNE : null),
        ),
        create: jest.fn().mockResolvedValue(LIGNE),
        update: jest.fn().mockResolvedValue(LIGNE),
        count: jest.fn().mockResolvedValue(1),
      },
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue({ id: UTILISATEUR_ID, personnel: null }),
      },
      departement: { findUnique: jest.fn().mockResolvedValue({ id: DEPARTEMENT_ID }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new PersonnelService(prisma as never, audit, makePerimetre({}));
  });

  function dernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][1];
  }
  function clientDuDernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][0];
  }
  function whereDeLaListe() {
    return prisma.personnel.findMany.mock.calls[0][0].where;
  }

  // ── Isolement du salaire ──────────────────────────────────────────────────

  describe('salaire jamais exposé', () => {
    it('aucune sélection Prisma du module ne demande le salaire', async () => {
      await service.findAll({ ...PAGE_DEFAUT }, ADMIN);
      await service.findOne('pers-1', ADMIN);
      await service.create(CREATION, acteurId);
      await service.update('pers-1', { poste: 'Chef de service' }, acteurId);

      const selections = [
        ...prisma.personnel.findMany.mock.calls,
        ...prisma.personnel.findUnique.mock.calls,
        ...prisma.personnel.create.mock.calls,
        ...prisma.personnel.update.mock.calls,
      ].map(([args]) => args.select);
      expect(selections.length).toBeGreaterThan(0);
      for (const select of selections) {
        expect(select).toBeDefined();
        expect(select).not.toHaveProperty('salaire');
      }
    });

    it('sélection exacte : identité, matricule, poste, statut, département, dates, actif', async () => {
      await service.findAll({ ...PAGE_DEFAUT }, ADMIN);

      const select = prisma.personnel.findMany.mock.calls[0][0].select;
      expect(Object.keys(select).sort()).toEqual(
        [
          'actif',
          'createdAt',
          'dateEmbauche',
          'departement',
          'departementId',
          'enseignant',
          'id',
          'matricule',
          'poste',
          'statutEmploi',
          'technicien',
          'updatedAt',
          'userId',
          'utilisateur',
        ].sort(),
      );
      expect(select.utilisateur).toEqual({ select: { nom: true, prenom: true } });
      expect(select.departement).toEqual({ select: { id: true, nom: true } });
      expect(select.enseignant).toEqual({ select: { id: true, specialite: true, grade: true } });
    });

    it('le salaire n\'est jamais écrit, ni à la création ni à la modification', async () => {
      await service.create(CREATION, acteurId);
      await service.update('pers-1', { poste: 'Chef de service' }, acteurId);

      expect(prisma.personnel.create.mock.calls[0][0].data).not.toHaveProperty('salaire');
      expect(prisma.personnel.update.mock.calls[0][0].data).not.toHaveProperty('salaire');
    });

    it('réponses de liste, de fiche, de création et de modification : aucun salaire', async () => {
      sansSalaire(await service.findAll({ ...PAGE_DEFAUT }, ADMIN));
      sansSalaire(await service.findOne('pers-1', ADMIN));
      sansSalaire(await service.create(CREATION, acteurId));
      sansSalaire(await service.update('pers-1', { actif: false }, acteurId));
      sansSalaire(await service.update('pers-1', {}, acteurId));
    });

    it('détails d\'audit (CREATE et UPDATE) : aucun salaire', async () => {
      await service.create(CREATION, acteurId);
      await service.update(
        'pers-1',
        { poste: 'Chef de service', statutEmploi: StatutEmploi.CONTRACTUEL, actif: false },
        acteurId,
      );

      for (const [, entree] of (audit.record as jest.Mock).mock.calls) sansSalaire(entree);
      for (const [args] of prisma.auditLog.create.mock.calls) sansSalaire(args);
    });
  });

  // ── Lecture ───────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('pagine, trie par nom, prénom puis matricule et renvoie {data, meta}', async () => {
      prisma.personnel.count.mockResolvedValue(41);

      const result = await service.findAll({ page: 3, limit: 20 }, ADMIN);

      expect(prisma.personnel.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [
            { utilisateur: { nom: 'asc' } },
            { utilisateur: { prenom: 'asc' } },
            { matricule: 'asc' },
          ],
          skip: 40,
          take: 20,
        }),
      );
      expect(result).toEqual({
        data: [REPONSE],
        meta: { total: 41, page: 3, limit: 20, totalPages: 3 },
      });
    });

    it('sans filtre : aucun critère (fiches actives et désactivées)', async () => {
      await service.findAll({ ...PAGE_DEFAUT }, ADMIN);

      expect(whereDeLaListe()).toEqual({});
    });

    it('recherche q : nom, prénom, matricule ou poste, sans tenir compte de la casse', async () => {
      await service.findAll({ ...PAGE_DEFAUT, q: 'ens' }, ADMIN);

      expect(whereDeLaListe().OR).toEqual([
        { utilisateur: { nom: { contains: 'ens', mode: 'insensitive' } } },
        { utilisateur: { prenom: { contains: 'ens', mode: 'insensitive' } } },
        { matricule: { contains: 'ens', mode: 'insensitive' } },
        { poste: { contains: 'ens', mode: 'insensitive' } },
      ]);
    });

    it('filtres combinés : département, statut et actif', async () => {
      await service.findAll(
        {
          ...PAGE_DEFAUT,
          departementId: DEPARTEMENT_ID,
          statutEmploi: StatutEmploi.VACATAIRE,
          actif: true,
        },
        ADMIN,
      );

      expect(whereDeLaListe()).toEqual({
        departementId: DEPARTEMENT_ID,
        statutEmploi: StatutEmploi.VACATAIRE,
        actif: true,
      });
    });

    it('filtre actif=false : appliqué tel quel (fiches désactivées)', async () => {
      await service.findAll({ ...PAGE_DEFAUT, actif: false }, ADMIN);

      expect(whereDeLaListe().actif).toBe(false);
    });

    it('count reçoit exactement le même where que findMany', async () => {
      await service.findAll({ ...PAGE_DEFAUT, q: 'x', actif: false }, ADMIN);

      expect(prisma.personnel.count).toHaveBeenCalledWith({ where: whereDeLaListe() });
    });

    it('fiche sans département : departement à null', async () => {
      prisma.personnel.findMany.mockResolvedValue([
        { ...LIGNE, departementId: null, departement: null },
      ]);

      const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN);

      expect(result.data[0].departement).toBeNull();
    });
  });

  describe('findOne', () => {
    it('renvoie la fiche mise en forme', async () => {
      await expect(service.findOne('pers-1', ADMIN)).resolves.toEqual(REPONSE);
    });

    it('introuvable → NotFoundException', async () => {
      prisma.personnel.findUnique.mockResolvedValue(null);

      await expect(service.findOne('absent', ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ── Création ──────────────────────────────────────────────────────────────

  describe('create', () => {
    it('crée la fiche rattachée au compte et journalise CREATE via tx', async () => {
      const result = await service.create(CREATION, acteurId);

      expect(prisma.personnel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            userId: UTILISATEUR_ID,
            matricule: 'PERS-2026-001',
            poste: 'Enseignant-chercheur',
            statutEmploi: StatutEmploi.FONCTIONNAIRE,
            dateEmbauche: new Date('2020-09-01'),
            departementId: DEPARTEMENT_ID,
          },
        }),
      );
      expect(result).toEqual(REPONSE);
      expect(dernierAudit()).toEqual({
        action: 'CREATE',
        entity: 'Personnel',
        entityId: 'pers-1',
        actorId: acteurId,
        details: {
          utilisateurId: UTILISATEUR_ID,
          matricule: 'PERS-2026-001',
          poste: 'Enseignant-chercheur',
          statutEmploi: StatutEmploi.FONCTIONNAIRE,
          dateEmbauche: '2020-09-01T00:00:00.000Z',
          departementId: DEPARTEMENT_ID,
        },
      });
      expect(clientDuDernierAudit()).toBe(prisma);
    });

    it('sans département : enregistrée à null, aucun contrôle de département', async () => {
      await service.create({ ...CREATION, departementId: undefined }, acteurId);

      expect(prisma.personnel.create.mock.calls[0][0].data.departementId).toBeNull();
      expect(prisma.departement.findUnique).not.toHaveBeenCalled();
    });

    it('la fiche n\'est jamais créée désactivée : actif n\'est pas écrit (défaut base : true)', async () => {
      await service.create(CREATION, acteurId);

      expect(prisma.personnel.create.mock.calls[0][0].data).not.toHaveProperty('actif');
    });

    it('compte introuvable → NotFoundException, ni écriture ni audit', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue(null);

      await expect(service.create(CREATION, acteurId)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.personnel.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('compte déjà doté d\'une fiche → 409, ni écriture ni audit', async () => {
      prisma.utilisateur.findUnique.mockResolvedValue({
        id: UTILISATEUR_ID,
        personnel: { id: 'pers-0' },
      });

      await expect(service.create(CREATION, acteurId)).rejects.toThrow(
        new ConflictException('Ce compte utilisateur a déjà une fiche du personnel'),
      );
      expect(prisma.personnel.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('matricule déjà utilisé → 409, ni écriture ni audit', async () => {
      prisma.personnel.findUnique.mockResolvedValue({ id: 'autre' });

      await expect(service.create(CREATION, acteurId)).rejects.toThrow(
        new ConflictException('Le matricule "PERS-2026-001" est déjà utilisé'),
      );
      expect(prisma.personnel.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('département introuvable → NotFoundException, ni écriture ni audit', async () => {
      prisma.departement.findUnique.mockResolvedValue(null);

      await expect(service.create(CREATION, acteurId)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.personnel.create).not.toHaveBeenCalled();
    });

    it('création concurrente sur le matricule (P2002) → 409 matricule', async () => {
      prisma.personnel.create.mockRejectedValueOnce(erreurUnicite(['matricule']));

      await expect(service.create(CREATION, acteurId)).rejects.toThrow(
        new ConflictException('Le matricule "PERS-2026-001" est déjà utilisé'),
      );
      expect(audit.record).not.toHaveBeenCalled();
    });

    it.each([[['userId']], ['Personnel_userId_key']])(
      'création concurrente sur le compte (P2002, cible %p) → 409 compte',
      async (cible) => {
        prisma.personnel.create.mockRejectedValueOnce(erreurUnicite(cible));

        await expect(service.create(CREATION, acteurId)).rejects.toThrow(
          new ConflictException('Ce compte utilisateur a déjà une fiche du personnel'),
        );
      },
    );

    it('autre erreur Prisma : propagée telle quelle', async () => {
      prisma.personnel.create.mockRejectedValueOnce(new Error('coupure'));

      await expect(service.create(CREATION, acteurId)).rejects.toThrow('coupure');
    });
  });

  // ── Mise à jour ───────────────────────────────────────────────────────────

  describe('update', () => {
    it('modifie les champs fournis et journalise UPDATE avec avant/après via tx', async () => {
      await service.update(
        'pers-1',
        { poste: 'Chef de service', statutEmploi: StatutEmploi.CONTRACTUEL },
        acteurId,
      );

      const appel = prisma.personnel.update.mock.calls[0][0];
      expect(appel.where).toEqual({ id: 'pers-1' });
      expect(appel.data).toMatchObject({
        poste: 'Chef de service',
        statutEmploi: StatutEmploi.CONTRACTUEL,
      });
      expect(dernierAudit()).toEqual({
        action: 'UPDATE',
        entity: 'Personnel',
        entityId: 'pers-1',
        actorId: acteurId,
        details: {
          champsModifies: ['poste', 'statutEmploi'],
          avant: { poste: 'Enseignant-chercheur', statutEmploi: StatutEmploi.FONCTIONNAIRE },
          apres: { poste: 'Chef de service', statutEmploi: StatutEmploi.CONTRACTUEL },
        },
      });
      expect(clientDuDernierAudit()).toBe(prisma);
    });

    it('date d\'embauche : convertie en Date, avant/après en ISO dans l\'audit', async () => {
      await service.update('pers-1', { dateEmbauche: '2021-10-01' }, acteurId);

      expect(prisma.personnel.update.mock.calls[0][0].data.dateEmbauche).toEqual(
        new Date('2021-10-01'),
      );
      expect(dernierAudit().details).toEqual({
        champsModifies: ['dateEmbauche'],
        avant: { dateEmbauche: '2020-09-01T00:00:00.000Z' },
        apres: { dateEmbauche: '2021-10-01T00:00:00.000Z' },
      });
    });

    it('détachement du département (null) : écrit à null, sans contrôle d\'existence', async () => {
      await service.update('pers-1', { departementId: null }, acteurId);

      expect(prisma.personnel.update.mock.calls[0][0].data.departementId).toBeNull();
      expect(prisma.departement.findUnique).not.toHaveBeenCalled();
      expect(dernierAudit().details).toEqual({
        champsModifies: ['departementId'],
        avant: { departementId: DEPARTEMENT_ID },
        apres: { departementId: null },
      });
    });

    it('nouveau département introuvable → NotFoundException, ni écriture ni audit', async () => {
      prisma.departement.findUnique.mockResolvedValue(null);

      await expect(
        service.update('pers-1', { departementId: '33333333-3333-4333-8333-333333333333' }, acteurId),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.personnel.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('désactivation : actif=false, opération DESACTIVATION, aucune suppression', async () => {
      prisma.personnel.update.mockResolvedValue({ ...LIGNE, actif: false });

      const result = await service.update('pers-1', { actif: false }, acteurId);

      expect(result.actif).toBe(false);
      expect(prisma.personnel.update.mock.calls[0][0].data.actif).toBe(false);
      expect(dernierAudit()).toMatchObject({
        action: 'UPDATE',
        details: {
          operation: 'DESACTIVATION',
          champsModifies: ['actif'],
          avant: { actif: true },
          apres: { actif: false },
        },
      });
    });

    it('réactivation d\'une fiche désactivée : opération REACTIVATION', async () => {
      prisma.personnel.findUnique.mockResolvedValue({ ...LIGNE, actif: false });

      await service.update('pers-1', { actif: true }, acteurId);

      expect(dernierAudit().details).toMatchObject({
        operation: 'REACTIVATION',
        avant: { actif: false },
        apres: { actif: true },
      });
    });

    it('actif inchangé (déjà actif) : pas d\'opération qualifiée', async () => {
      await service.update('pers-1', { actif: true }, acteurId);

      expect(dernierAudit().details).not.toHaveProperty('operation');
    });

    it('corps vide : aucune écriture, aucun audit, renvoie la fiche courante', async () => {
      const result = await service.update('pers-1', {}, acteurId);

      expect(result).toEqual(REPONSE);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('nouveau matricule porté par une autre fiche → 409, ni écriture ni audit', async () => {
      prisma.personnel.findUnique
        .mockResolvedValueOnce(LIGNE)
        .mockResolvedValueOnce({ id: 'pers-2' });

      await expect(
        service.update('pers-1', { matricule: 'PERS-2026-002' }, acteurId),
      ).rejects.toThrow(new ConflictException('Le matricule "PERS-2026-002" est déjà utilisé'));
      expect(prisma.personnel.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('matricule inchangé : pas de contrôle d\'unicité superflu', async () => {
      await service.update('pers-1', { matricule: 'PERS-2026-001' }, acteurId);

      expect(prisma.personnel.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.personnel.update).toHaveBeenCalled();
    });

    it('modification concurrente du matricule (P2002) → 409', async () => {
      prisma.personnel.update.mockRejectedValueOnce(erreurUnicite(['matricule']));

      await expect(
        service.update('pers-1', { matricule: 'PERS-2026-002' }, acteurId),
      ).rejects.toThrow(new ConflictException('Le matricule "PERS-2026-002" est déjà utilisé'));
    });

    it('introuvable → NotFoundException', async () => {
      prisma.personnel.findUnique.mockResolvedValue(null);

      await expect(service.update('absent', { poste: 'X' }, acteurId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.personnel.update).not.toHaveBeenCalled();
    });
  });
});
