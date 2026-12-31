import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { NatureRequete, StatutRequete, SousServiceIT } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { ListRequeteQueryDto } from './dto/list-requete-query.dto';
import { RequeteService } from './requete.service';

interface PrismaMock {
  personnel: { findUnique: jest.Mock };
  technicien: { findFirst: jest.Mock };
  requete: {
    create: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    findUnique: jest.Mock;
    findUniqueOrThrow: jest.Mock;
    updateMany: jest.Mock;
  };
  auditLog: { create: jest.Mock };
  /** Transaction interactive : le callback reçoit le mock lui-même. */
  $transaction: jest.Mock;
}

const PAGE_1 = { page: 1, limit: 20 };

const DEMANDEUR = { utilisateur: { id: 'user-dem', estActif: true, nom: 'Diallo', prenom: 'Fatou' } };

function makeRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'req-1',
    demandeurId: 'pers-1',
    nature: NatureRequete.PANNE_MATERIEL,
    sousServiceCible: SousServiceIT.MAINTENANCE,
    description: 'Écran cassé',
    statut: StatutRequete.OUVERTE,
    dateOuverture: new Date(),
    dateCloture: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    demandeur: DEMANDEUR,
    ...overrides,
  };
}

function makeUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: 'user-1',
    email: 'u@isseg.local',
    nom: 'Test',
    prenom: 'User',
    estActif: true,
    roles: ['ENSEIGNANT'],
    permissions: [],
    ...overrides,
  };
}

describe('RequeteService', () => {
  let service: RequeteService;
  let audit: AuditService;
  let prisma: PrismaMock;
  let notifier: jest.Mock;

  beforeEach(() => {
    prisma = {
      personnel: { findUnique: jest.fn().mockResolvedValue({ id: 'pers-1' }) },
      technicien: { findFirst: jest.fn().mockResolvedValue(null) },
      requete: {
        create: jest.fn().mockResolvedValue(makeRow()),
        findMany: jest.fn().mockResolvedValue([makeRow()]),
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue(makeRow()),
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue(makeRow({ statut: StatutRequete.CLOTUREE, dateCloture: new Date() })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    notifier = jest.fn().mockResolvedValue([]);
    service = new RequeteService(prisma as never, audit, { notifier } as never);
  });

  describe('create', () => {
    it('aucun profil Personnel → ForbiddenException', async () => {
      prisma.personnel.findUnique.mockResolvedValue(null);
      await expect(
        service.create({ nature: NatureRequete.PANNE_MATERIEL, description: 'x'.repeat(10) }, 'user-1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('route automatiquement vers le bon sous-service (PANNE_MATERIEL → MAINTENANCE)', async () => {
      await service.create({ nature: NatureRequete.PANNE_MATERIEL, description: 'Écran cassé' }, 'user-1');
      expect(prisma.requete.create).toHaveBeenCalledWith({
        data: {
          demandeurId: 'pers-1',
          nature: NatureRequete.PANNE_MATERIEL,
          sousServiceCible: SousServiceIT.MAINTENANCE,
          description: 'Écran cassé',
        },
        select: expect.anything(),
      });
    });

    it('route INCIDENT_SECURITE → CYBER', async () => {
      await service.create({ nature: NatureRequete.INCIDENT_SECURITE, description: 'Phishing détecté' }, 'user-1');
      expect(prisma.requete.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ sousServiceCible: SousServiceIT.CYBER }) }),
      );
    });
  });

  describe('findAll', () => {
    it('appelant sans profil Personnel ni Technicien → page vide, aucune requête DB', async () => {
      prisma.personnel.findUnique.mockResolvedValue(null);
      const result = await service.findAll(PAGE_1, makeUser({ roles: ['ETUDIANT'] }));
      expect(result).toEqual({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } });
      expect(prisma.requete.findMany).not.toHaveBeenCalled();
    });

    it('demandeur → filtre sur son propre demandeurId', async () => {
      await service.findAll(PAGE_1, makeUser({ roles: ['ENSEIGNANT'] }));
      expect(prisma.requete.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ demandeurId: 'pers-1' }), skip: 0, take: 20 }),
      );
    });

    it('TECHNICIEN → filtre sur le sous-service de son profil Technicien', async () => {
      prisma.technicien.findFirst.mockResolvedValue({ id: 'tech-1', sousService: SousServiceIT.CYBER });
      await service.findAll(PAGE_1, makeUser({ roles: ['TECHNICIEN'] }));
      expect(prisma.requete.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ sousServiceCible: SousServiceIT.CYBER }) }),
      );
    });

    it('RESPONSABLE_IT → aucun filtre de périmètre', async () => {
      await service.findAll(PAGE_1, makeUser({ roles: ['RESPONSABLE_IT'] }));
      expect(prisma.requete.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.not.objectContaining({ demandeurId: expect.anything() }) }),
      );
    });

    it.each(['TECHNICIEN', 'RESPONSABLE_IT', 'ADMIN'])(
      'mesRequetes → seulement les siennes, même pour %s',
      async (role) => {
        prisma.technicien.findFirst.mockResolvedValue({ id: 'tech-1', sousService: SousServiceIT.CYBER });
        await service.findAll({ ...PAGE_1, mesRequetes: true }, makeUser({ roles: [role] }));
        expect(prisma.requete.findMany.mock.calls[0][0].where).toEqual({
          demandeurId: 'pers-1',
          statut: undefined,
        });
      },
    );

    it('mesRequetes sans fiche du personnel → page vide, même pour RESPONSABLE_IT', async () => {
      prisma.personnel.findUnique.mockResolvedValue(null);
      const result = await service.findAll(
        { ...PAGE_1, mesRequetes: true },
        makeUser({ roles: ['RESPONSABLE_IT'] }),
      );
      expect(result.data).toEqual([]);
      expect(prisma.requete.findMany).not.toHaveBeenCalled();
    });

    it('mesRequetes : « false » dans l’adresse reste faux, autre valeur refusée', () => {
      const lire = (mesRequetes?: string) =>
        plainToInstance(ListRequeteQueryDto, { mesRequetes }, { enableImplicitConversion: true });
      expect(lire('true').mesRequetes).toBe(true);
      expect(lire('false').mesRequetes).toBe(false);
      expect(validateSync(lire())).toHaveLength(0);
      expect(validateSync(lire('oui'))).toHaveLength(1);
    });

    it('page 2, limite 5 → skip/take calculés correctement, meta reflète le total', async () => {
      prisma.requete.count.mockResolvedValue(12);
      const result = await service.findAll(
        { page: 2, limit: 5 },
        makeUser({ roles: ['RESPONSABLE_IT'] }),
      );
      expect(prisma.requete.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 5, take: 5 }));
      expect(result.meta).toEqual({ total: 12, page: 2, limit: 5, totalPages: 3 });
    });
  });

  describe('findOne', () => {
    it('requête introuvable → NotFoundException', async () => {
      prisma.requete.findUnique.mockResolvedValue(null);
      await expect(service.findOne('missing', makeUser())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('demandeur différent, non technicien/responsable → ForbiddenException', async () => {
      prisma.personnel.findUnique.mockResolvedValue({ id: 'un-autre-personnel' });
      await expect(service.findOne('req-1', makeUser())).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('prendreEnCharge', () => {
    it('requête ouverte → EN_COURS, tracée, demandeur prévenu', async () => {
      prisma.requete.findUniqueOrThrow.mockResolvedValue(makeRow({ statut: StatutRequete.EN_COURS }));
      const result = await service.prendreEnCharge('req-1', makeUser({ roles: ['RESPONSABLE_IT'] }));
      expect(result.statut).toBe(StatutRequete.EN_COURS);
      expect(prisma.requete.updateMany).toHaveBeenCalledWith({
        where: { id: 'req-1', statut: StatutRequete.OUVERTE },
        data: {
          statut: StatutRequete.EN_COURS,
          priseEnChargeParId: 'user-1',
          priseEnChargeLe: expect.any(Date),
        },
      });
      expect(audit.record).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ actorId: 'user-1', details: { statutAvant: 'OUVERTE', statutApres: 'EN_COURS' } }),
      );
      expect(notifier.mock.calls[0][1]).toMatchObject({ titre: 'Requête informatique prise en charge' });
    });

    it('déjà en cours → ConflictException', async () => {
      prisma.requete.findUnique.mockResolvedValue(makeRow({ statut: StatutRequete.EN_COURS }));
      await expect(service.prendreEnCharge('req-1', makeUser({ roles: ['RESPONSABLE_IT'] }))).rejects.toThrow(
        'Cette requête est déjà prise en charge.',
      );
    });

    it('technicien d’un autre sous-service → ForbiddenException', async () => {
      prisma.technicien.findFirst.mockResolvedValue({ id: 'tech-1', sousService: SousServiceIT.CYBER });
      await expect(service.prendreEnCharge('req-1', makeUser({ roles: ['TECHNICIEN'] }))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.requete.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('cloturer', () => {
    beforeEach(() => {
      prisma.requete.findUnique.mockResolvedValue(makeRow({ statut: StatutRequete.EN_COURS }));
    });

    it('requête jamais prise en charge → ConflictException, rien n’est écrit', async () => {
      prisma.requete.findUnique.mockResolvedValue(makeRow());
      await expect(service.cloturer('req-1', makeUser({ roles: ['RESPONSABLE_IT'] }))).rejects.toThrow(
        'Cette requête doit être prise en charge avant d’être clôturée.',
      );
      expect(prisma.requete.updateMany).not.toHaveBeenCalled();
    });

    it('déjà clôturée → ConflictException', async () => {
      prisma.requete.findUnique.mockResolvedValue(makeRow({ statut: StatutRequete.CLOTUREE }));
      await expect(service.cloturer('req-1', makeUser({ roles: ['RESPONSABLE_IT'] }))).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('technicien d’un autre sous-service → ForbiddenException', async () => {
      prisma.technicien.findFirst.mockResolvedValue({ id: 'tech-1', sousService: SousServiceIT.CENTRE_INFORMATIQUE });
      await expect(service.cloturer('req-1', makeUser({ roles: ['TECHNICIEN'] }))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('RESPONSABLE_IT → clôture réussie', async () => {
      const result = await service.cloturer('req-1', makeUser({ roles: ['RESPONSABLE_IT'] }));
      expect(result.statut).toBe(StatutRequete.CLOTUREE);
      expect(prisma.requete.updateMany).toHaveBeenCalledWith({
        where: { id: 'req-1', statut: StatutRequete.EN_COURS },
        data: { statut: StatutRequete.CLOTUREE, dateCloture: expect.any(Date) },
      });
    });

    it('prévient le demandeur, sans recopier la description', async () => {
      await service.cloturer('req-1', makeUser({ roles: ['RESPONSABLE_IT'] }));
      expect(notifier).toHaveBeenCalledTimes(1);
      expect(notifier).toHaveBeenCalledWith(
        prisma,
        {
          destinataireIds: ['user-dem'],
          categorie: 'SUPPORT_IT',
          titre: 'Requête informatique clôturée',
          message: 'Votre requête « panne de matériel » a été clôturée par le service informatique.',
          lien: '/assistance/req-1',
          entity: 'Requete',
          entityId: 'req-1',
        },
        'user-1',
      );
    });

    it('demandeur qui clôture sa propre requête, ou compte désactivé → aucune notification', async () => {
      await service.cloturer('req-1', makeUser({ id: 'user-dem', roles: ['RESPONSABLE_IT'] }));
      prisma.requete.findUniqueOrThrow.mockResolvedValue(
        makeRow({ demandeur: { utilisateur: { ...DEMANDEUR.utilisateur, estActif: false } } }),
      );
      await service.cloturer('req-1', makeUser({ roles: ['RESPONSABLE_IT'] }));
      expect(notifier).not.toHaveBeenCalled();
    });

    it('clôturée entre la lecture et l’écriture → ConflictException, ni audit ni notification', async () => {
      prisma.requete.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.cloturer('req-1', makeUser({ roles: ['RESPONSABLE_IT'] }))).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(audit.record).not.toHaveBeenCalled();
      expect(notifier).not.toHaveBeenCalled();
    });
  });
});
