import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { DecisionEtapeCircuit, IssueCircuit, Prisma, StatutAbandon } from '@prisma/client';
import { makeMoodleSyncInactif } from '../../../test/moodle-sync-test';
import type { IssueInstanceCircuit } from '../../circuits/circuits.service';
import { AuditService } from '../../common/audit/audit.service';
import { lireConfigAbandon } from './abandon.config';
import { AbandonService } from './abandon.service';

// ── Mock Prisma (client interactif) ──────────────────────────────────────────
interface TxMock {
  abandon: {
    findUnique: jest.Mock;
    findUniqueOrThrow: jest.Mock;
    create: jest.Mock;
    updateMany: jest.Mock;
  };
  inscription: { findUnique: jest.Mock; update: jest.Mock };
  decisionCircuit: { findFirst: jest.Mock };
  instanceCircuit: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
}

const ACTOR = 'user-actor-1';
const AGENT = { id: ACTOR, roles: ['SECRETARIAT_CENTRAL'] };
const ETUDIANT_USER = 'user-etudiant-1';

function makeAbandon(overrides: Record<string, unknown> = {}) {
  return {
    id: 'abandon-1',
    etudiantId: 'etu-1',
    anneeId: 'annee-1',
    statut: StatutAbandon.CONSTATE,
    dateConstat: new Date('2026-01-01'),
    signaleParId: 'user-signale-1',
    dateDemandeReprise: null,
    dateDecisionReprise: null,
    decideParId: null,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  };
}

/** Abandon tel que relu par la demande de reprise (étudiant et année inclus). */
function makeAbandonDetail(overrides: Record<string, unknown> = {}) {
  return {
    ...makeAbandon(overrides),
    etudiant: { userId: ETUDIANT_USER, utilisateur: { nom: 'Camara', prenom: 'Fatou' } },
    anneeUniversitaire: { libelle: '2026-2027' },
  };
}

function issue(overrides: Partial<IssueInstanceCircuit> = {}): IssueInstanceCircuit {
  return {
    instanceId: 'instance-1',
    circuit: 'REPRISE_COURS',
    entity: 'Abandon',
    entityId: 'abandon-1',
    statut: 'TERMINE',
    issue: IssueCircuit.ACCORDE,
    acteurId: 'user-scolarite-1',
    ...overrides,
  };
}

describe('AbandonService', () => {
  let service: AbandonService;
  let audit: AuditService;
  let tx: TxMock;
  let prisma: { $transaction: jest.Mock };
  let circuits: { demarrer: jest.Mock; definitions: jest.Mock; enregistrerIssue: jest.Mock };
  let notifications: { notifier: jest.Mock };

  function monter(env: Record<string, string> = {}) {
    return new AbandonService(
      prisma as never,
      audit,
      makeMoodleSyncInactif(),
      circuits as never,
      notifications as never,
      lireConfigAbandon(env),
    );
  }

  beforeEach(() => {
    tx = {
      abandon: {
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
      inscription: {
        findUnique: jest.fn().mockResolvedValue({
          classe: { filiere: { departementId: 'dep-1', section: { id: 'sec-1', actif: true } } },
        }),
        update: jest.fn(),
      },
      decisionCircuit: { findFirst: jest.fn().mockResolvedValue(null) },
      instanceCircuit: { findUnique: jest.fn().mockResolvedValue({ initiateurId: ACTOR }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    tx.abandon.updateMany.mockResolvedValue({ count: 1 });
    tx.inscription.update.mockResolvedValue({});

    prisma = { $transaction: jest.fn((cb: (t: TxMock) => unknown) => cb(tx)) };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    circuits = {
      demarrer: jest.fn().mockResolvedValue({ id: 'instance-1' }),
      definitions: jest
        .fn()
        .mockReturnValue([{ code: 'REPRISE_COURS', etapes: [{ code: 'DECISION', nature: 'DECISION' }] }]),
      enregistrerIssue: jest.fn(),
    };
    notifications = { notifier: jest.fn().mockResolvedValue([]) };
    service = monter();
  });

  /** Dernière entrée soumise à AuditService, et client utilisé pour l'écrire. */
  function dernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][1];
  }
  function clientDuDernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][0];
  }

  // ── signaler() ───────────────────────────────────────────────────────────
  describe('signaler', () => {
    it("crée l'Abandon (CONSTATE) et désactive l'inscription correspondante", async () => {
      tx.inscription.findUnique.mockResolvedValue({
        id: 'inscription-1',
        etudiantId: 'etu-1',
        anneeId: 'annee-1',
      });
      tx.abandon.create.mockResolvedValue(makeAbandon());

      const result = await service.signaler({ etudiantId: 'etu-1', anneeId: 'annee-1' }, ACTOR);

      expect(tx.abandon.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { etudiantId: 'etu-1', anneeId: 'annee-1', signaleParId: ACTOR } }),
      );
      expect(tx.inscription.update).toHaveBeenCalledWith({
        where: { id: 'inscription-1' },
        data: { estActive: false },
      });
      expect(result.statut).toBe(StatutAbandon.CONSTATE);
    });

    it("lève NotFoundException si aucune inscription ne correspond, sans créer l'abandon", async () => {
      tx.inscription.findUnique.mockResolvedValue(null);

      await expect(
        service.signaler({ etudiantId: 'etu-1', anneeId: 'annee-1' }, ACTOR),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.abandon.create).not.toHaveBeenCalled();
      expect(tx.inscription.update).not.toHaveBeenCalled();
    });

    it('lève ConflictException (409) sur doublon étudiant+année (P2002)', async () => {
      tx.inscription.findUnique.mockResolvedValue({
        id: 'inscription-1',
        etudiantId: 'etu-1',
        anneeId: 'annee-1',
      });
      tx.abandon.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'x' }),
      );

      await expect(
        service.signaler({ etudiantId: 'etu-1', anneeId: 'annee-1' }, ACTOR),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(tx.inscription.update).not.toHaveBeenCalled();
    });
  });

  // ── demanderReprise() ────────────────────────────────────────────────────
  describe('demanderReprise', () => {
    it('CONSTATE → REPRISE_DEMANDEE : statut + dateDemandeReprise', async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail({ statut: StatutAbandon.CONSTATE }));
      tx.abandon.findUniqueOrThrow.mockResolvedValue(
        makeAbandon({ statut: StatutAbandon.REPRISE_DEMANDEE, dateDemandeReprise: new Date() }),
      );

      const result = await service.demanderReprise('abandon-1', AGENT);

      expect(tx.abandon.updateMany).toHaveBeenCalledWith({
        where: { id: 'abandon-1', statut: StatutAbandon.CONSTATE },
        data: expect.objectContaining({ statut: StatutAbandon.REPRISE_DEMANDEE }),
      });
      expect(result.statut).toBe(StatutAbandon.REPRISE_DEMANDEE);
    });

    it("lève NotFoundException si l'abandon est introuvable", async () => {
      tx.abandon.findUnique.mockResolvedValue(null);
      await expect(service.demanderReprise('absent', AGENT)).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.abandon.updateMany).not.toHaveBeenCalled();
    });

    it('lève UnprocessableEntityException (422) depuis un état terminal', async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail({ statut: StatutAbandon.REPRISE_ACCORDEE }));
      await expect(service.demanderReprise('abandon-1', AGENT)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      expect(tx.abandon.updateMany).not.toHaveBeenCalled();
    });

    it('lève ConflictException (409) sur conflit de concurrence (CAS count=0), sans lancer le circuit', async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail({ statut: StatutAbandon.CONSTATE }));
      tx.abandon.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.demanderReprise('abandon-1', AGENT)).rejects.toBeInstanceOf(ConflictException);
      expect(circuits.demarrer).not.toHaveBeenCalled();
    });

    it("REPRISE_REFUSEE → REPRISE_DEMANDEE : un refus n'est pas définitif, le recours est autorisé", async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail({ statut: StatutAbandon.REPRISE_REFUSEE }));
      tx.abandon.findUniqueOrThrow.mockResolvedValue(
        makeAbandon({ statut: StatutAbandon.REPRISE_DEMANDEE, dateDemandeReprise: new Date() }),
      );

      const result = await service.demanderReprise('abandon-1', AGENT);

      expect(tx.abandon.updateMany).toHaveBeenCalledWith({
        where: { id: 'abandon-1', statut: StatutAbandon.REPRISE_REFUSEE },
        data: expect.objectContaining({ statut: StatutAbandon.REPRISE_DEMANDEE }),
      });
      expect(result.statut).toBe(StatutAbandon.REPRISE_DEMANDEE);
    });
    it('lance le circuit REPRISE_COURS dans la transaction : objet, section, initiateur', async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail());
      tx.abandon.findUniqueOrThrow.mockResolvedValue(makeAbandon({ statut: StatutAbandon.REPRISE_DEMANDEE }));

      const result = await service.demanderReprise('abandon-1', AGENT);

      expect(circuits.demarrer).toHaveBeenCalledWith(tx, {
        circuit: 'REPRISE_COURS',
        objet: 'Demande de reprise de cours — Camara Fatou (2026-2027)',
        entity: 'Abandon',
        entityId: 'abandon-1',
        sectionId: 'sec-1',
        initiateurId: ACTOR,
      });
      expect(result.instanceCircuitId).toBe('instance-1');
    });

    it('section fermée : le département de la filière désigne les responsables', async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail());
      tx.abandon.findUniqueOrThrow.mockResolvedValue(makeAbandon({ statut: StatutAbandon.REPRISE_DEMANDEE }));
      tx.inscription.findUnique.mockResolvedValue({
        classe: { filiere: { departementId: 'dep-1', section: { id: 'sec-1', actif: false } } },
      });

      await service.demanderReprise('abandon-1', AGENT);

      expect(circuits.demarrer).toHaveBeenCalledWith(tx, expect.objectContaining({ departementId: 'dep-1' }));
      expect(circuits.demarrer.mock.calls[0][1]).not.toHaveProperty('sectionId');
    });

    it('un échec du lancement du circuit fait échouer la demande', async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail());
      circuits.demarrer.mockRejectedValue(
        new ConflictException('Un circuit est déjà en cours pour cet objet'),
      );
      await expect(service.demanderReprise('abandon-1', AGENT)).rejects.toBeInstanceOf(ConflictException);
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('étudiant : sa propre demande est acceptée, celle d’un autre est introuvable (404)', async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail());
      tx.abandon.findUniqueOrThrow.mockResolvedValue(makeAbandon({ statut: StatutAbandon.REPRISE_DEMANDEE }));
      await service.demanderReprise('abandon-1', { id: ETUDIANT_USER, roles: ['ETUDIANT'] });
      expect(circuits.demarrer).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ initiateurId: ETUDIANT_USER }),
      );

      circuits.demarrer.mockClear();
      await expect(
        service.demanderReprise('abandon-1', { id: 'autre-etudiant', roles: ['ETUDIANT'] }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(circuits.demarrer).not.toHaveBeenCalled();
    });

    it('ABANDON_REPRISE_PAR_ETUDIANT=false : l’étudiant ne dépose plus lui-même (404)', async () => {
      service = monter({ ABANDON_REPRISE_PAR_ETUDIANT: 'false' });
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail());
      await expect(
        service.demanderReprise('abandon-1', { id: ETUDIANT_USER, roles: ['ETUDIANT'] }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(service.rolesAdmisDemande()).toEqual(['SECRETARIAT_CENTRAL', 'SCOLARITE']);
    });
  });

  // ── Démarrage du module ───────────────────────────────────────────────────
  describe('onModuleInit', () => {
    it('s’abonne à l’issue du circuit REPRISE_COURS', () => {
      service.onModuleInit();
      expect(circuits.enregistrerIssue).toHaveBeenCalledWith('REPRISE_COURS', expect.any(Function));
    });

    it('refuse de démarrer si le circuit n’a plus d’étape de décision', () => {
      circuits.definitions.mockReturnValue([
        { code: 'REPRISE_COURS', etapes: [{ code: 'X', nature: 'AVIS' }] },
      ]);
      expect(() => service.onModuleInit()).toThrow(/sans étape de décision/);
    });
  });

  // ── Issue du circuit ──────────────────────────────────────────────────────
  describe('appliquerIssueReprise', () => {
    const demande = (overrides: Record<string, unknown> = {}) => ({
      ...makeAbandon({ statut: StatutAbandon.REPRISE_DEMANDEE, ...overrides }),
      etudiant: { userId: ETUDIANT_USER },
    });

    it('ACCORDE : REPRISE_ACCORDEE, inscription réactivée, décideur = auteur de l’étape de décision', async () => {
      tx.abandon.findUnique.mockResolvedValue(demande());
      const decideLe = new Date('2026-03-01');
      tx.decisionCircuit.findFirst.mockResolvedValue({ auteurId: 'user-dga', createdAt: decideLe });

      await service.appliquerIssueReprise(tx as never, issue());

      expect(tx.decisionCircuit.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            instanceId: 'instance-1',
            decision: { in: [DecisionEtapeCircuit.ACCORDE, DecisionEtapeCircuit.REFUSE] },
          },
        }),
      );
      expect(tx.abandon.updateMany).toHaveBeenCalledWith({
        where: { id: 'abandon-1', statut: StatutAbandon.REPRISE_DEMANDEE },
        data: {
          statut: StatutAbandon.REPRISE_ACCORDEE,
          decideParId: 'user-dga',
          dateDecisionReprise: decideLe,
        },
      });
      expect(tx.inscription.update).toHaveBeenCalledWith({
        where: { etudiantId_anneeId: { etudiantId: 'etu-1', anneeId: 'annee-1' } },
        data: { estActive: true },
      });
      expect(dernierAudit()).toMatchObject({
        action: 'UPDATE',
        entity: 'Abandon',
        actorId: 'user-scolarite-1',
        details: { statutApres: 'REPRISE_ACCORDEE', instanceCircuitId: 'instance-1' },
      });
    });

    it('REFUSE : REPRISE_REFUSEE sans toucher à l’inscription', async () => {
      tx.abandon.findUnique.mockResolvedValue(demande());
      await service.appliquerIssueReprise(tx as never, issue({ issue: IssueCircuit.REFUSE }));
      expect(tx.abandon.updateMany.mock.calls[0][0].data.statut).toBe(StatutAbandon.REPRISE_REFUSEE);
      expect(tx.inscription.update).not.toHaveBeenCalled();
    });

    it.each([
      ['première demande retirée', null, StatutAbandon.CONSTATE],
      ['recours retiré après un refus', 'user-dga', StatutAbandon.REPRISE_REFUSEE],
    ])('ANNULE (%s) : retour à l’état d’avant la demande', async (_cas, decideParId, attendu) => {
      tx.abandon.findUnique.mockResolvedValue(demande({ decideParId }));
      await service.appliquerIssueReprise(tx as never, issue({ statut: 'ANNULE', issue: null }));
      expect(tx.abandon.updateMany).toHaveBeenCalledWith({
        where: { id: 'abandon-1', statut: StatutAbandon.REPRISE_DEMANDEE },
        data: { statut: attendu },
      });
      expect(tx.inscription.update).not.toHaveBeenCalled();
    });

    it('notifie l’étudiant quand un agent a lancé le circuit, pas quand c’est lui', async () => {
      tx.abandon.findUnique.mockResolvedValue(demande());
      await service.appliquerIssueReprise(tx as never, issue());
      expect(notifications.notifier).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          destinataireIds: [ETUDIANT_USER],
          entity: 'Abandon',
          entityId: 'abandon-1',
        }),
        'user-scolarite-1',
      );

      notifications.notifier.mockClear();
      tx.instanceCircuit.findUnique.mockResolvedValue({ initiateurId: ETUDIANT_USER });
      tx.abandon.findUnique.mockResolvedValue(demande());
      await service.appliquerIssueReprise(tx as never, issue());
      expect(notifications.notifier).not.toHaveBeenCalled();
    });

    it('aucune demande en cours : 409, la clôture du circuit est annulée', async () => {
      tx.abandon.findUnique.mockResolvedValue({ ...demande(), statut: StatutAbandon.CONSTATE });
      await expect(service.appliquerIssueReprise(tx as never, issue())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.abandon.updateMany).not.toHaveBeenCalled();
    });

    it('circuit terminé sans décision : 422', async () => {
      tx.abandon.findUnique.mockResolvedValue(demande());
      await expect(service.appliquerIssueReprise(tx as never, issue({ issue: null }))).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
    });

    it('conflit de concurrence (CAS count=0) : 409, aucune réactivation', async () => {
      tx.abandon.findUnique.mockResolvedValue(demande());
      tx.abandon.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.appliquerIssueReprise(tx as never, issue())).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(tx.inscription.update).not.toHaveBeenCalled();
    });

    it('objet d’un autre type : ignoré', async () => {
      await service.appliquerIssueReprise(tx as never, issue({ entity: 'Courrier' }));
      expect(tx.abandon.findUnique).not.toHaveBeenCalled();
    });
  });

  // ── Audit métier (BACK-01, lot 5) ──────────────────────────────────────────

  describe('audit métier', () => {
    it("signaler : CREATE sur l'abandon, l'étudiant restant un détail", async () => {
      tx.inscription.findUnique.mockResolvedValue({
        id: 'inscription-1',
        etudiantId: 'etu-1',
        anneeId: 'annee-1',
      });
      tx.abandon.create.mockResolvedValue(makeAbandon());

      await service.signaler({ etudiantId: 'etu-1', anneeId: 'annee-1' }, ACTOR);

      const e = dernierAudit();
      expect(e.action).toBe('CREATE');
      expect(e.entity).toBe('Abandon');
      expect(e.actorId).toBe(ACTOR);
      // L'étudiant concerné n'est PAS l'acteur : c'est la scolarité qui signale.
      expect(e.details).toMatchObject({ etudiantId: 'etu-1' });
      expect(e.actorId).not.toBe('etu-1');
    });

    it('demanderReprise : UPDATE journalisant la transition de statut', async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail());
      tx.abandon.findUniqueOrThrow.mockResolvedValue(makeAbandon());

      await service.demanderReprise('abandon-1', AGENT);

      const e = dernierAudit();
      expect(e.action).toBe('UPDATE');
      expect(e.entity).toBe('Abandon');
      expect(e.entityId).toBe('abandon-1');
      expect(e.actorId).toBe(ACTOR);
      expect(e.details).toMatchObject({ statutApres: 'REPRISE_DEMANDEE' });
    });

    it("l'audit passe par le client de la transaction", async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail());
      tx.abandon.findUniqueOrThrow.mockResolvedValue(makeAbandon());

      await service.demanderReprise('abandon-1', AGENT);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(clientDuDernierAudit()).toBe(tx);
    });

    it("une transition invalide n'écrit aucun audit", async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail({ statut: StatutAbandon.REPRISE_ACCORDEE }));

      await expect(service.demanderReprise('abandon-1', AGENT)).rejects.toBeDefined();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it("un conflit de concurrence n'écrit aucun audit", async () => {
      tx.abandon.findUnique.mockResolvedValue(makeAbandonDetail());
      tx.abandon.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.demanderReprise('abandon-1', AGENT)).rejects.toBeDefined();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
