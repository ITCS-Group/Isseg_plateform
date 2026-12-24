import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { StatutSignalementScolarite, TypeSignalementScolarite } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { lireConfigSignalements } from './signalements.config';
import { SignalementsService } from './signalements.service';

const SCOL = { id: 'user-scol', roles: ['SCOLARITE'] };
const ETU = { id: 'user-etu', roles: ['ETUDIANT'] };
const ID = 'sig-1';

function ligne(over: Record<string, unknown> = {}) {
  return {
    id: ID,
    etudiantId: 'etu-1',
    type: TypeSignalementScolarite.ETAT_CIVIL,
    champ: 'DATE_NAISSANCE',
    valeurConstatee: '2003-02-01',
    valeurAttendue: '2003-01-02',
    description: 'Date inversée sur le relevé',
    statut: StatutSignalementScolarite.OUVERT,
    signaleParId: ETU.id,
    transmisLe: null,
    transmisParId: null,
    transmisA: null,
    commentaireTransmission: null,
    closLe: null,
    closParId: null,
    motifCloture: null,
    version: 1,
    createdAt: new Date('2026-12-01'),
    etudiant: {
      id: 'etu-1',
      matriculeUnique: 'ISSEG-1',
      userId: ETU.id,
      utilisateur: { nom: 'Camara', prenom: 'Fatou' },
    },
    ...over,
  };
}

const ETUDIANT = {
  id: 'etu-1',
  userId: ETU.id,
  matriculeUnique: 'ISSEG-1',
  utilisateur: { nom: 'Camara', prenom: 'Fatou' },
};

const ETAT_CIVIL = {
  type: TypeSignalementScolarite.ETAT_CIVIL,
  champ: 'DATE_NAISSANCE',
  valeurConstatee: '2003-02-01',
  valeurAttendue: '2003-01-02',
  description: 'Date inversée sur le relevé',
};
const BOURSE = { type: TypeSignalementScolarite.BOURSE, description: 'Bourse non versée depuis octobre' };

describe('SignalementsService (S-09)', () => {
  let tx: {
    $queryRaw: jest.Mock;
    signalementScolarite: {
      create: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      updateMany: jest.Mock;
    };
    utilisateur: { findMany: jest.Mock };
    auditLog: { create: jest.Mock };
  };
  let prisma: {
    $transaction: jest.Mock;
    etudiant: { findUnique: jest.Mock };
    signalementScolarite: { findUnique: jest.Mock; findMany: jest.Mock; count: jest.Mock };
  };
  let audit: AuditService;
  let notifications: { notifier: jest.Mock };

  function monter(env: Record<string, string> = {}) {
    return new SignalementsService(
      prisma as never,
      audit,
      notifications as never,
      lireConfigSignalements(env),
    );
  }

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      signalementScolarite: {
        create: jest.fn().mockResolvedValue({ id: ID }),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn().mockResolvedValue(ligne()),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      utilisateur: { findMany: jest.fn().mockResolvedValue([{ id: 'scol-a' }, { id: 'scol-b' }]) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma = {
      $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
      etudiant: { findUnique: jest.fn().mockResolvedValue(ETUDIANT) },
      signalementScolarite: {
        findUnique: jest.fn().mockResolvedValue(ligne()),
        findMany: jest.fn().mockResolvedValue([ligne()]),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    notifications = { notifier: jest.fn().mockResolvedValue([]) };
  });

  describe('dépôt', () => {
    it('étudiant : état civil enregistré, audit sans valeurs, Scolarité notifiée', async () => {
      const res = await monter().creerPourMoi({ ...ETAT_CIVIL }, ETU);
      expect(tx.$queryRaw).toHaveBeenCalled();
      expect(tx.signalementScolarite.create).toHaveBeenCalledWith({
        data: { etudiantId: 'etu-1', signaleParId: ETU.id, ...ETAT_CIVIL },
        select: { id: true },
      });
      const entree = (audit.record as jest.Mock).mock.calls[0][1];
      expect(entree).toMatchObject({ action: 'CREATE', entity: 'SignalementScolarite', entityId: ID });
      expect(JSON.stringify(entree.details)).not.toMatch(/2003|inversée/);
      expect(entree.details).toMatchObject({
        type: 'ETAT_CIVIL',
        champ: 'DATE_NAISSANCE',
        origine: 'ETUDIANT',
      });
      expect(tx.utilisateur.findMany.mock.calls[0][0].where).toMatchObject({
        estActif: true,
        id: { not: ETU.id },
        roles: { some: { role: { nomRole: { in: ['SCOLARITE'] } } } },
      });
      const notif = notifications.notifier.mock.calls[0][1];
      expect(notif.destinataireIds).toEqual(['scol-a', 'scol-b']);
      expect(notif.message).not.toMatch(/2003|inversée/);
      expect(res).toMatchObject({ id: ID, parEtudiant: true, description: 'Date inversée sur le relevé' });
    });

    it('étudiant : plafond de signalements en cours atteint → 422, rien créé', async () => {
      tx.signalementScolarite.count.mockResolvedValue(2);
      await expect(
        monter({ SIGNALEMENT_MAX_OUVERTS_ETUDIANT: '2' }).creerPourMoi({ ...BOURSE }, ETU),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
      expect(tx.signalementScolarite.count.mock.calls[0][0].where).toEqual({
        etudiantId: 'etu-1',
        signaleParId: ETU.id,
        statut: { in: ['OUVERT', 'TRANSMIS'] },
      });
      expect(tx.signalementScolarite.create).not.toHaveBeenCalled();
    });

    it('étudiant sans fiche → 404', async () => {
      prisma.etudiant.findUnique.mockResolvedValue(null);
      await expect(monter().creerPourMoi({ ...BOURSE }, ETU)).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([
      ['bourse avec champ', { ...BOURSE, champ: 'NOM' }],
      ['bourse avec valeur', { ...BOURSE, valeurAttendue: 'x' }],
      ['état civil sans champ', { ...ETAT_CIVIL, champ: undefined }],
      ['état civil sans valeur constatée', { ...ETAT_CIVIL, valeurConstatee: undefined }],
      ['état civil, champ inconnu', { ...ETAT_CIVIL, champ: 'RELIGION' }],
    ])('contenu incohérent (%s) → 400', async (_cas, dto) => {
      await expect(monter().creerPourMoi(dto as never, ETU)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('Scolarité : bourse par matricule, valeurs à NULL, étudiant notifié', async () => {
      prisma.signalementScolarite.findUnique.mockResolvedValue(
        ligne({
          type: 'BOURSE',
          champ: null,
          valeurConstatee: null,
          valeurAttendue: null,
          signaleParId: SCOL.id,
        }),
      );
      const res = await monter().creer({ ...BOURSE, matricule: 'ISSEG-1' }, SCOL);
      expect(prisma.etudiant.findUnique.mock.calls[0][0].where).toEqual({ matriculeUnique: 'ISSEG-1' });
      expect(tx.signalementScolarite.create.mock.calls[0][0].data).toEqual({
        etudiantId: 'etu-1',
        signaleParId: SCOL.id,
        type: 'BOURSE',
        champ: null,
        valeurConstatee: null,
        valeurAttendue: null,
        description: BOURSE.description,
      });
      expect(tx.signalementScolarite.count).not.toHaveBeenCalled();
      expect(notifications.notifier.mock.calls[0][1]).toMatchObject({
        destinataireIds: [ETU.id],
        lien: `/etudiant/signalements/${ID}`,
      });
      expect(res.parEtudiant).toBe(false);
    });

    it('Scolarité : matricule inconnu → 404', async () => {
      prisma.etudiant.findUnique.mockResolvedValue(null);
      await expect(monter().creer({ ...BOURSE, matricule: 'X' }, SCOL)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('transmission', () => {
    it('état civil : service des examens par défaut, version incrémentée, étudiant notifié', async () => {
      await monter().transmettre(ID, { version: 1 }, SCOL);
      const maj = tx.signalementScolarite.updateMany.mock.calls[0][0];
      expect(maj.where).toEqual({ id: ID, version: 1 });
      expect(maj.data).toMatchObject({
        statut: 'TRANSMIS',
        transmisParId: SCOL.id,
        transmisA: 'Service des examens',
        commentaireTransmission: null,
        version: { increment: 1 },
      });
      expect((audit.record as jest.Mock).mock.calls[0][1].details).toEqual({
        operation: 'transmission',
        destinataire: 'Service des examens',
      });
      expect(notifications.notifier).toHaveBeenCalledTimes(1);
      expect(notifications.notifier.mock.calls[0][1].destinataireIds).toEqual([ETU.id]);
    });

    it('bourse sans destinataire configuré ni saisi → 422 ; saisi → accepté', async () => {
      tx.signalementScolarite.findUnique.mockResolvedValue(ligne({ type: 'BOURSE', champ: null }));
      await expect(monter().transmettre(ID, { version: 1 }, SCOL)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      await monter().transmettre(ID, { version: 1, destinataire: 'Service des bourses' }, SCOL);
      expect(tx.signalementScolarite.updateMany.mock.calls[0][0].data.transmisA).toBe('Service des bourses');
    });

    it('version périmée, statut transmis, concurrence → 409', async () => {
      await expect(monter().transmettre(ID, { version: 2 }, SCOL)).rejects.toBeInstanceOf(ConflictException);
      tx.signalementScolarite.findUnique.mockResolvedValue(ligne({ statut: 'TRANSMIS' }));
      await expect(monter().transmettre(ID, { version: 1 }, SCOL)).rejects.toBeInstanceOf(ConflictException);
      tx.signalementScolarite.findUnique.mockResolvedValue(ligne());
      tx.signalementScolarite.updateMany.mockResolvedValue({ count: 0 });
      await expect(monter().transmettre(ID, { version: 1 }, SCOL)).rejects.toBeInstanceOf(ConflictException);
      expect(audit.record).not.toHaveBeenCalled();
    });
  });

  describe('clôture', () => {
    it('signalement transmis ouvert par un agent : étudiant et agent notifiés', async () => {
      tx.signalementScolarite.findUnique.mockResolvedValue(
        ligne({ statut: 'TRANSMIS', signaleParId: 'agent-2', transmisA: 'Service des examens' }),
      );
      await monter().clore(ID, { version: 1, motif: 'Relevé corrigé' }, SCOL);
      expect(tx.signalementScolarite.updateMany.mock.calls[0][0].data).toMatchObject({
        statut: 'CLOS',
        closParId: SCOL.id,
        motifCloture: 'Relevé corrigé',
      });
      expect((audit.record as jest.Mock).mock.calls[0][1].details).toEqual({
        operation: 'cloture',
        statutAvant: 'TRANSMIS',
      });
      const destinataires = notifications.notifier.mock.calls.map((c) => c[1].destinataireIds);
      expect(destinataires).toEqual([[ETU.id], ['agent-2']]);
    });

    it('déjà clos → 409', async () => {
      tx.signalementScolarite.findUnique.mockResolvedValue(ligne({ statut: 'CLOS' }));
      await expect(monter().clore(ID, { version: 1, motif: 'x' }, SCOL)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('introuvable → 404', async () => {
      tx.signalementScolarite.findUnique.mockResolvedValue(null);
      await expect(monter().clore(ID, { version: 1, motif: 'x' }, SCOL)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('lecture', () => {
    it('détail : rôle de lecture ou étudiant concerné ; 404 pour un autre compte', async () => {
      await expect(monter().detail(ID, { id: 'admin', roles: ['ADMIN'] })).resolves.toMatchObject({ id: ID });
      await expect(monter().detail(ID, ETU)).resolves.toMatchObject({ id: ID });
      await expect(monter().detail(ID, { id: 'autre', roles: ['ETUDIANT'] })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(monter().detail(ID, { id: 'ens', roles: ['ENSEIGNANT'] })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('liste : filtres et recherche, ligne sans exposé ni valeurs', async () => {
      const res = await monter().lister({ page: 2, limit: 10, statut: 'OUVERT', type: 'BOURSE', q: 'cam' });
      const args = prisma.signalementScolarite.findMany.mock.calls[0][0];
      expect(args.where).toMatchObject({ statut: 'OUVERT', type: 'BOURSE' });
      expect(args.where.etudiant.OR).toHaveLength(3);
      expect(args.skip).toBe(10);
      expect(args.select.description).toBeUndefined();
      expect(res.meta).toEqual({ total: 1, page: 2, limit: 10, totalPages: 1 });
    });

    it('mes signalements : limités à la fiche de l’étudiant connecté', async () => {
      await monter().miens({ page: 1, limit: 20 }, ETU);
      expect(prisma.etudiant.findUnique.mock.calls[0][0].where).toEqual({ userId: ETU.id });
      expect(prisma.signalementScolarite.findMany.mock.calls[0][0].where).toEqual({
        etudiantId: 'etu-1',
        statut: undefined,
        type: undefined,
      });
    });
  });
});
