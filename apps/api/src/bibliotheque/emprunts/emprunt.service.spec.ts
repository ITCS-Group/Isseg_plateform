import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { StatutEmprunt, StatutOuvrage, TypeAbonne } from '@prisma/client';
import { makeLoanRulesService } from '../../../test/loan-rules-test';
import { AuditService } from '../../common/audit/audit.service';
import { EmpruntService } from './emprunt.service';

interface PrismaMock {
  ouvrage: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock; findUniqueOrThrow: jest.Mock };
  abonne: { findUnique: jest.Mock };
  etudiant: { findUnique: jest.Mock };
  emprunt: {
    count: jest.Mock;
    findUnique: jest.Mock;
    findUniqueOrThrow: jest.Mock;
    create: jest.Mock;
    updateMany: jest.Mock;
    findMany: jest.Mock;
  };
  $queryRaw: jest.Mock;
  $transaction: jest.Mock;
  auditLog: {
    create: jest.Mock;
  };
}

const OUVRAGE = {
  id: 'ouv-1',
  titre: 'Livre Test',
  nombreExemplaires: 3,
  exemplairesDisponibles: 2,
  statut: StatutOuvrage.DISPONIBLE,
};

// Type par défaut = ENSEIGNANT : c'est le seul type autorisé à emprunter à
// domicile par défaut (config BIBLIOTHEQUE_EMPRUNT_DOMICILE_TYPES_AUTORISES),
// donc le fixture "happy path" doit représenter ce cas, pas un étudiant.
const ABONNE = {
  id: 'ab-1',
  utilisateurId: 'user-1',
  typeAbonne: TypeAbonne.ENSEIGNANT,
  statutActif: true,
  limiteEmprunts: 10,
  dureePretJours: 30,
};

/** Pagination par défaut (cf. PaginationDto) — page 1, 20 éléments. */
const PAGE_DEFAUT = { page: 1, limit: 20 };

const EMPRUNT_ROW = {
  id: 'emp-1',
  ouvrageId: 'ouv-1',
  emprunteurId: 'user-1',
  dateEmprunt: new Date(),
  dateRetourPrevue: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
  dateRetourEffectif: null,
  renouvellementsRestants: 1,
  statut: StatutEmprunt.EN_COURS,
  retardJours: 0,
  montantPenalite: 0,
  penalitesPayees: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  ouvrage: { titre: 'Livre Test' },
  emprunteur: { nom: 'Etu', prenom: 'Diant' },
};

/** Config par défaut : seul ENSEIGNANT est autorisé à emprunter à domicile. */
function makeConfigService(typesAutorises: string[] = ['ENSEIGNANT']) {
  return { get: jest.fn().mockReturnValue(typesAutorises) };
}

/** Acteur des mutations. Prisma est mocké : aucune contrainte de clé étrangère. */
const acteurId = 'acteur-1';

describe('EmpruntService', () => {
  let service: EmpruntService;
  let audit: AuditService;
  let prisma: PrismaMock;
  let regularityService: { checkRegularity: jest.Mock };
  let config: { get: jest.Mock };

  beforeEach(() => {
    prisma = {
      ouvrage: {
        findUnique: jest.fn().mockResolvedValue(OUVRAGE),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue(OUVRAGE),
      },
      abonne: { findUnique: jest.fn().mockResolvedValue(ABONNE) },
      etudiant: { findUnique: jest.fn().mockResolvedValue(null) },
      emprunt: {
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn().mockResolvedValue(EMPRUNT_ROW),
        create: jest.fn().mockResolvedValue(EMPRUNT_ROW),
        findUniqueOrThrow: jest.fn().mockResolvedValue(EMPRUNT_ROW),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(prisma)),
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
    };
    regularityService = { checkRegularity: jest.fn() };
    config = makeConfigService();
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new EmpruntService(
      prisma as never,
      regularityService as never,
      config as never,
      audit,
      makeLoanRulesService(),
    );
  });

  describe('create', () => {
    it('ouvrage introuvable → NotFoundException', async () => {
      prisma.ouvrage.findUnique.mockResolvedValue(null);
      await expect(service.create({ ouvrageId: 'x', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('aucun exemplaire disponible → ConflictException', async () => {
      prisma.ouvrage.findUnique.mockResolvedValue({ ...OUVRAGE, exemplairesDisponibles: 0 });
      await expect(service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('aucun profil abonné → NotFoundException', async () => {
      prisma.abonne.findUnique.mockResolvedValue(null);
      await expect(service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('abonnement inactif → ForbiddenException', async () => {
      prisma.abonne.findUnique.mockResolvedValue({ ...ABONNE, statutActif: false });
      await expect(service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('étudiant non régulier (config étendue pour isoler le check régularité) → ForbiddenException, aucune écriture', async () => {
      config.get.mockReturnValue(['ENSEIGNANT', 'ETUDIANT_L1_L2']);
      prisma.abonne.findUnique.mockResolvedValue({ ...ABONNE, typeAbonne: TypeAbonne.ETUDIANT_L1_L2 });
      prisma.etudiant.findUnique.mockResolvedValue({ matriculeUnique: 'ISSEG-2026-0001' });
      regularityService.checkRegularity.mockResolvedValue({
        isRegular: false,
        reason: 'Frais non soldés',
      });

      await expect(service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.emprunt.create).not.toHaveBeenCalled();
    });

    it('non-étudiant (pas de fiche Etudiant) → régularité non vérifiée, emprunt créé', async () => {
      prisma.etudiant.findUnique.mockResolvedValue(null);
      const result = await service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);

      expect(regularityService.checkRegularity).not.toHaveBeenCalled();
      expect(result.id).toBe('emp-1');
    });

    it('étudiant régulier (config étendue) → régularité vérifiée, emprunt créé', async () => {
      config.get.mockReturnValue(['ENSEIGNANT', 'ETUDIANT_L1_L2']);
      prisma.abonne.findUnique.mockResolvedValue({ ...ABONNE, typeAbonne: TypeAbonne.ETUDIANT_L1_L2 });
      prisma.etudiant.findUnique.mockResolvedValue({ matriculeUnique: 'ISSEG-2026-0001' });
      regularityService.checkRegularity.mockResolvedValue({ isRegular: true });

      const result = await service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);

      expect(regularityService.checkRegularity).toHaveBeenCalledWith('ISSEG-2026-0001');
      expect(result.id).toBe('emp-1');
    });

    // ── Restriction prêt à domicile (décision métier 05/08/2026) ──────────────
    it('type d’abonné non autorisé par défaut (ETUDIANT_L1_L2) → ForbiddenException, régularité jamais vérifiée', async () => {
      prisma.abonne.findUnique.mockResolvedValue({ ...ABONNE, typeAbonne: TypeAbonne.ETUDIANT_L1_L2 });

      await expect(service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(regularityService.checkRegularity).not.toHaveBeenCalled();
      expect(prisma.emprunt.create).not.toHaveBeenCalled();
    });

    it('ENSEIGNANT autorisé par défaut → emprunt créé', async () => {
      const result = await service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);
      expect(result.id).toBe('emp-1');
    });

    it('config étendue à ETUDIANT_L1_L2 → un étudiant peut désormais emprunter (sans nouveau code)', async () => {
      config.get.mockReturnValue(['ENSEIGNANT', 'ETUDIANT_L1_L2']);
      prisma.abonne.findUnique.mockResolvedValue({ ...ABONNE, typeAbonne: TypeAbonne.ETUDIANT_L1_L2 });

      const result = await service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);
      expect(result.id).toBe('emp-1');
    });

    it('type d’abonné non listé dans la config (PERSONNEL_ADMIN) → ForbiddenException', async () => {
      config.get.mockReturnValue(['ENSEIGNANT']);
      prisma.abonne.findUnique.mockResolvedValue({ ...ABONNE, typeAbonne: TypeAbonne.PERSONNEL_ADMIN });

      await expect(service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('quota atteint (empruntsEnCours >= limiteEmprunts) → ConflictException', async () => {
      prisma.emprunt.count.mockResolvedValue(10); // ABONNE par défaut = ENSEIGNANT, limiteEmprunts 10
      await expect(service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('création : décompte conditionnel en base, EMPRUNTE seulement si le stock est à zéro', async () => {
      await service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);

      expect(prisma.ouvrage.updateMany.mock.calls).toEqual([
        [
          {
            where: { id: 'ouv-1', exemplairesDisponibles: { gt: 0 } },
            data: { exemplairesDisponibles: { decrement: 1 } },
          },
        ],
        [{ where: { id: 'ouv-1', exemplairesDisponibles: 0 }, data: { statut: StatutOuvrage.EMPRUNTE } }],
      ]);
    });

    it('dernier exemplaire pris entre-temps → ConflictException, aucun emprunt ni audit', async () => {
      prisma.ouvrage.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.emprunt.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('abonnement désactivé entre-temps → ForbiddenException, stock intact', async () => {
      prisma.abonne.findUnique
        .mockResolvedValueOnce(ABONNE)
        .mockResolvedValueOnce({ ...ABONNE, statutActif: false });

      await expect(service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.ouvrage.updateMany).not.toHaveBeenCalled();
    });

    it('le plafond est compté après le verrou sur l’abonné', async () => {
      await service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);

      expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        prisma.emprunt.count.mock.invocationCallOrder[0],
      );
    });

    it('dateRetourPrevue = dateEmprunt + dureePretJours de l’abonné', async () => {
      const result = await service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);
      const createCall = prisma.emprunt.create.mock.calls[0][0];
      const diffJours =
        (createCall.data.dateRetourPrevue.getTime() - createCall.data.dateEmprunt.getTime()) /
        (24 * 60 * 60 * 1000);
      expect(diffJours).toBeCloseTo(30, 5); // ABONNE par défaut = ENSEIGNANT (30j)
      void result;
    });

    it('renouvellementsRestants = renouvellements de la règle par défaut (ENSEIGNANT → 2)', async () => {
      await service.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);
      expect(prisma.emprunt.create.mock.calls[0][0].data.renouvellementsRestants).toBe(2);
    });
  });

  // ── Règles de prêt surchargées par la configuration (BIBLIOTHEQUE_PRET_*) ──
  describe('create — règles de prêt configurées', () => {
    /** Abonné sans quota ni durée propres : la règle de son type s'applique. */
    const ABONNE_SANS_VALEURS_PROPRES = { ...ABONNE, limiteEmprunts: null, dureePretJours: null };

    function serviceAvecRegles(env: Record<string, string>) {
      return new EmpruntService(
        prisma as never,
        regularityService as never,
        config as never,
        audit,
        makeLoanRulesService(env),
      );
    }

    const joursEntre = (data: { dateEmprunt: Date; dateRetourPrevue: Date }) =>
      (data.dateRetourPrevue.getTime() - data.dateEmprunt.getTime()) / (24 * 60 * 60 * 1000);

    beforeEach(() => {
      prisma.abonne.findUnique.mockResolvedValue(ABONNE_SANS_VALEURS_PROPRES);
    });

    it('sans surcharge : durée, quota et renouvellements par défaut (30 j, 10, 2)', async () => {
      const svc = serviceAvecRegles({});
      await svc.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);
      const data = prisma.emprunt.create.mock.calls[0][0].data;
      expect(joursEntre(data)).toBeCloseTo(30, 5);
      expect(data.renouvellementsRestants).toBe(2);

      prisma.emprunt.count.mockResolvedValue(10);
      await expect(svc.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('durée surchargée : dateRetourPrevue = dateEmprunt + durée configurée', async () => {
      const svc = serviceAvecRegles({ BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS: '7' });
      await svc.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);
      expect(joursEntre(prisma.emprunt.create.mock.calls[0][0].data)).toBeCloseTo(7, 5);
    });

    it('quota surchargé : refus dès que le plafond configuré est atteint', async () => {
      const svc = serviceAvecRegles({ BIBLIOTHEQUE_PRET_ENSEIGNANT_EMPRUNTS_MAX: '4' });

      prisma.emprunt.count.mockResolvedValue(3);
      await expect(svc.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).resolves.toBeDefined();

      prisma.emprunt.count.mockResolvedValue(4);
      await expect(svc.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toThrow(
        "Quota d'emprunts atteint (4/4).",
      );
    });

    it.each([
      ['0', 0],
      ['5', 5],
    ])('renouvellements surchargés à %s : renouvellementsRestants initialisé à %i', async (valeur, attendu) => {
      const svc = serviceAvecRegles({ BIBLIOTHEQUE_PRET_ENSEIGNANT_RENOUVELLEMENTS_MAX: valeur });
      await svc.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);
      expect(prisma.emprunt.create.mock.calls[0][0].data.renouvellementsRestants).toBe(attendu);
    });

    it('le quota et la durée propres à l’abonné priment sur la configuration', async () => {
      prisma.abonne.findUnique.mockResolvedValue({ ...ABONNE, limiteEmprunts: 2, dureePretJours: 10 });
      const svc = serviceAvecRegles({
        BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS: '60',
        BIBLIOTHEQUE_PRET_ENSEIGNANT_EMPRUNTS_MAX: '50',
      });

      await svc.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId);
      expect(joursEntre(prisma.emprunt.create.mock.calls[0][0].data)).toBeCloseTo(10, 5);

      prisma.emprunt.count.mockResolvedValue(2);
      await expect(svc.create({ ouvrageId: 'ouv-1', emprunteurId: 'user-1' }, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('retour', () => {
    it('emprunt introuvable → NotFoundException', async () => {
      prisma.emprunt.findUnique.mockResolvedValue(null);
      await expect(service.retour('x', acteurId)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('déjà retourné → ConflictException', async () => {
      prisma.emprunt.findUnique.mockResolvedValue({ ...EMPRUNT_ROW, statut: StatutEmprunt.RETOURNE });
      await expect(service.retour('emp-1', acteurId)).rejects.toBeInstanceOf(ConflictException);
    });

    it('retour simultané déjà enregistré → ConflictException, stock et audit intacts', async () => {
      prisma.emprunt.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.retour('emp-1', acteurId)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.ouvrage.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('retour à temps → retardJours = 0', async () => {
      const futur = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
      prisma.emprunt.findUnique.mockResolvedValue({ ...EMPRUNT_ROW, dateRetourPrevue: futur });

      await service.retour('emp-1', acteurId);

      expect(prisma.emprunt.updateMany.mock.calls[0][0].data.retardJours).toBe(0);
      expect(prisma.emprunt.updateMany.mock.calls[0][0].data.statut).toBe(StatutEmprunt.RETOURNE);
    });

    it('retour en retard → retardJours > 0', async () => {
      const passe = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
      prisma.emprunt.findUnique.mockResolvedValue({ ...EMPRUNT_ROW, dateRetourPrevue: passe });

      await service.retour('emp-1', acteurId);

      expect(prisma.emprunt.updateMany.mock.calls[0][0].data.retardJours).toBeGreaterThanOrEqual(3);
    });

    it('retour : incrémente exemplairesDisponibles et repasse DISPONIBLE si EMPRUNTE', async () => {
      prisma.ouvrage.findUniqueOrThrow.mockResolvedValue({
        ...OUVRAGE,
        exemplairesDisponibles: 0,
        statut: StatutOuvrage.EMPRUNTE,
      });

      await service.retour('emp-1', acteurId);

      expect(prisma.ouvrage.update).toHaveBeenCalledWith({
        where: { id: 'ouv-1' },
        data: { exemplairesDisponibles: 1, statut: StatutOuvrage.DISPONIBLE },
      });
    });

    it('retour : exemplairesDisponibles ne dépasse jamais nombreExemplaires', async () => {
      prisma.ouvrage.findUniqueOrThrow.mockResolvedValue({
        ...OUVRAGE,
        nombreExemplaires: 3,
        exemplairesDisponibles: 3,
      });

      await service.retour('emp-1', acteurId);

      expect(prisma.ouvrage.update.mock.calls[0][0].data.exemplairesDisponibles).toBe(3);
    });
  });

  describe('findAll — scoping', () => {
    it('ETUDIANT : emprunteurId forcé à son propre id, filtre query ignoré', async () => {
      prisma.emprunt.findMany = jest.fn().mockResolvedValue([]);
      await service.findAll(
        { ...PAGE_DEFAUT, emprunteurId: 'autre-utilisateur' },
        { id: 'user-1', roles: ['ETUDIANT'] },
      );

      expect(prisma.emprunt.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ emprunteurId: 'user-1' }) }),
      );
    });

    it('BIBLIOTHECAIRE : filtre query respecté (non forcé)', async () => {
      prisma.emprunt.findMany = jest.fn().mockResolvedValue([]);
      await service.findAll(
        { ...PAGE_DEFAUT, emprunteurId: 'autre-utilisateur' },
        { id: 'bib-1', roles: ['BIBLIOTHECAIRE'] },
      );

      expect(prisma.emprunt.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ emprunteurId: 'autre-utilisateur' }) }),
      );
    });
  });

  // ── findAll — pagination (BACK-02-A) ────────────────────────────────────────
  describe('findAll — pagination', () => {
    const BIB = { id: 'bib-1', roles: ['BIBLIOTHECAIRE'] };

    it('page par défaut : renvoie {data, meta} avec skip=0/take=20', async () => {
      prisma.emprunt.findMany.mockResolvedValue([EMPRUNT_ROW]);
      prisma.emprunt.count.mockResolvedValue(1);

      const result = await service.findAll({ ...PAGE_DEFAUT }, BIB);

      expect(prisma.emprunt.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 20 }),
      );
      expect(result.data).toHaveLength(1);
      expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
    });

    it('meta.total vient du count filtré (même where que findMany)', async () => {
      prisma.emprunt.findMany.mockResolvedValue([EMPRUNT_ROW]);
      prisma.emprunt.count.mockResolvedValue(33);

      const result = await service.findAll(
        { ...PAGE_DEFAUT, statut: StatutEmprunt.EN_COURS },
        BIB,
      );

      expect(prisma.emprunt.count).toHaveBeenCalledWith({
        where: { emprunteurId: undefined, statut: StatutEmprunt.EN_COURS },
      });
      expect(result.meta.total).toBe(33);
    });

    it('dernière page partielle : skip/take corrects, totalPages arrondi au supérieur', async () => {
      prisma.emprunt.findMany.mockResolvedValue([EMPRUNT_ROW]);
      prisma.emprunt.count.mockResolvedValue(21);

      const result = await service.findAll({ page: 2, limit: 20 }, BIB);

      expect(prisma.emprunt.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 20, take: 20 }),
      );
      expect(result.meta).toEqual({ total: 21, page: 2, limit: 20, totalPages: 2 });
    });

    it('collection vide : totalPages plancher à 1', async () => {
      prisma.emprunt.findMany.mockResolvedValue([]);
      prisma.emprunt.count.mockResolvedValue(0);

      const result = await service.findAll({ ...PAGE_DEFAUT }, BIB);

      expect(result.data).toEqual([]);
      expect(result.meta).toEqual({ total: 0, page: 1, limit: 20, totalPages: 1 });
    });

    it('pagination + filtre statut, scoping ETUDIANT toujours appliqué', async () => {
      prisma.emprunt.findMany.mockResolvedValue([EMPRUNT_ROW]);
      prisma.emprunt.count.mockResolvedValue(4);

      const result = await service.findAll(
        { page: 2, limit: 2, statut: StatutEmprunt.EN_RETARD, emprunteurId: 'autre' },
        { id: 'user-1', roles: ['ETUDIANT'] },
      );

      expect(prisma.emprunt.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { emprunteurId: 'user-1', statut: StatutEmprunt.EN_RETARD },
          skip: 2,
          take: 2,
        }),
      );
      expect(result.meta).toEqual({ total: 4, page: 2, limit: 2, totalPages: 2 });
    });
  });
});
