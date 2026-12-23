import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, SessionNotes, StatutReclamationNotes, TypeEpreuve } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import type { NotificationsService } from '../../notifications/notifications.service';
import type { DecideursCircuitNotesService } from '../lot-notes/decideurs-circuit-notes.service';
import type { LotNotesService } from '../lot-notes/lot-notes.service';
import { ReclamationsNotesService, ROLES_ETAT_SANS_RESTRICTION } from './reclamations-notes.service';

const LOT_ID = 'lot-1';
const RECL_ID = 'rec-1';
const ETUDIANT = { id: 'user-etu', roles: ['ETUDIANT'] };
const CHEF = { id: 'chef', roles: ['CHEF_SECTION'] };
const DGA = { id: 'dga', roles: ['DGA_ETUDES'] };
const PAGE = { page: 1, limit: 20 };
const JOUR = 24 * 60 * 60 * 1000;

function lotContexte(publieLe: Date | null = new Date(Date.now() - 2 * JOUR), etape = 'PUBLIE') {
  return {
    id: LOT_ID,
    etapeCourante: etape,
    version: 7,
    coursClasseId: 'cc-1',
    anneeId: 'annee-1',
    session: SessionNotes.NORMALE,
    publieLe,
    coursClasse: {
      cours: { codeCours: 'SEDU-101', titre: 'Psychologie', enseignant: { personnel: { userId: 'titulaire' } } },
      classe: {
        libelle: 'L1 A',
        filiere: { id: 'fil-1', departementId: 'dep-1', section: { id: 'sec-1', departementId: 'dep-1' } },
      },
    },
    anneeUniversitaire: { libelle: '2026-2027' },
  };
}

function reclamationRow(overrides: Record<string, unknown> = {}) {
  return {
    id: RECL_ID,
    lotId: LOT_ID,
    etudiantId: 'etu-1',
    motif: 'Copie mal corrigée',
    statut: StatutReclamationNotes.DEPOSEE,
    deposeeLe: new Date('2026-12-24T09:00:00.000Z'),
    decideeLe: null,
    motifDecision: null,
    version: 1,
    lot: lotContexte(),
    etudiant: { matriculeUnique: 'MAT-1', userId: ETUDIANT.id, utilisateur: { nom: 'BAH', prenom: 'Awa' } },
    note: { id: 'note-1', noteBrute: new Prisma.Decimal('8.5'), epreuve: { type: TypeEpreuve.EXAMEN } },
    evenements: [],
    ...overrides,
  };
}

function setup(options: { dureeJours?: number } = {}) {
  const prisma = {
    etudiant: { findUnique: jest.fn().mockResolvedValue({ id: 'etu-1' }) },
    communicationNotesEtudiant: { findUnique: jest.fn().mockResolvedValue({ id: 'com-1' }) },
    lotNotes: { findUnique: jest.fn().mockResolvedValue(lotContexte()) },
    noteEtudiant: { findFirst: jest.fn().mockResolvedValue({ id: 'note-1' }) },
    reclamationNotes: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: RECL_ID }),
      findUnique: jest.fn().mockResolvedValue(reclamationRow()),
      findMany: jest.fn().mockResolvedValue([reclamationRow()]),
      count: jest.fn().mockResolvedValue(1),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    evenementReclamationNotes: { create: jest.fn().mockResolvedValue({}) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'com-1' }]),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(prisma));
  const audit = new AuditService();
  jest.spyOn(audit, 'record');
  jest.spyOn(audit, 'recordConsultation');
  const notifications = { notifier: jest.fn().mockResolvedValue(['n-1']) };
  const decideurs = {
    rolesEtape: jest.fn().mockReturnValue(['CHEF_SECTION']),
    destinataires: jest.fn().mockResolvedValue(['chef']),
    habilitation: jest.fn().mockResolvedValue({ habilite: true, role: 'CHEF_SECTION' }),
    filtreCouvertureEtape: jest.fn().mockResolvedValue({ coursClasse: { classe: { filiereId: { in: ['fil-1'] } } } }),
  };
  const lots = { findResumeDansPerimetre: jest.fn().mockResolvedValue({ id: LOT_ID }) };
  const service = new ReclamationsNotesService(
    prisma as never,
    audit,
    notifications as unknown as NotificationsService,
    decideurs as unknown as DecideursCircuitNotesService,
    lots as unknown as LotNotesService,
    { dureeJours: options.dureeJours ?? 15 },
  );
  return { service, prisma, audit, notifications, decideurs, lots };
}

const depot = (overrides: Record<string, unknown> = {}) => ({ lotId: LOT_ID, motif: 'Copie mal corrigée', ...overrides });

describe('ReclamationsNotesService.deposer (N-05)', () => {
  it('dépôt : verrou de la communication, réclamation, historique, audit sans motif, section notifiée', async () => {
    const { service, prisma, audit, notifications, decideurs } = setup();

    const resultat = await service.deposer(depot({ noteId: 'note-1' }), ETUDIANT);

    expect(prisma.communicationNotesEtudiant.findUnique).toHaveBeenCalledWith({
      where: { lotId_etudiantId: { lotId: LOT_ID, etudiantId: 'etu-1' } },
      select: { id: true },
    });
    expect(prisma.noteEtudiant.findFirst.mock.calls[0][0].where).toEqual({
      id: 'note-1',
      AND: [
        {
          epreuve: { coursClasseId: 'cc-1', type: { not: 'RATTRAPAGE' } },
          inscription: { anneeId: 'annee-1' },
        },
        { inscription: { etudiantId: 'etu-1' } },
      ],
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.reclamationNotes.findFirst).toHaveBeenCalledWith({
      where: { lotId: LOT_ID, etudiantId: 'etu-1', statut: 'DEPOSEE' },
      select: { id: true },
    });
    expect(prisma.reclamationNotes.create).toHaveBeenCalledWith({
      data: { lotId: LOT_ID, etudiantId: 'etu-1', noteId: 'note-1', motif: 'Copie mal corrigée' },
      select: { id: true },
    });
    expect(prisma.evenementReclamationNotes.create).toHaveBeenCalledWith({
      data: { reclamationId: RECL_ID, statut: 'DEPOSEE', acteurId: ETUDIANT.id },
    });
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'CREATE',
      entity: 'ReclamationNotes',
      entityId: RECL_ID,
      actorId: ETUDIANT.id,
      details: { lotId: LOT_ID, etudiantId: 'etu-1', noteId: 'note-1' },
    });
    expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain('Copie mal corrigée');
    expect(decideurs.destinataires).toHaveBeenCalledWith(prisma, expect.objectContaining({ id: LOT_ID }), 'SECTION');
    const notification = notifications.notifier.mock.calls[0][1];
    expect(notification).toEqual(
      expect.objectContaining({
        destinataireIds: ['chef'],
        lien: `/pedagogie/reclamations-notes/${RECL_ID}`,
        entity: 'ReclamationNotes',
        entityId: RECL_ID,
      }),
    );
    expect(notification.message).not.toContain('Copie mal corrigée');
    expect(resultat).toEqual(
      expect.objectContaining({
        id: RECL_ID,
        statut: 'DEPOSEE',
        noteVisee: { noteId: 'note-1', epreuveType: 'EXAMEN', note: 8.5 },
        etudiantNom: 'BAH',
        evenements: [],
      }),
    );
  });

  it('compte sans fiche étudiant → 403', async () => {
    const { service, prisma } = setup();
    prisma.etudiant.findUnique.mockResolvedValue(null);
    await expect(service.deposer(depot(), ETUDIANT)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lot non communiqué à l’étudiant → 404, sans lecture du lot', async () => {
    const { service, prisma } = setup();
    prisma.communicationNotesEtudiant.findUnique.mockResolvedValue(null);
    await expect(service.deposer(depot(), ETUDIANT)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.lotNotes.findUnique).not.toHaveBeenCalled();
  });

  it('lot plus publié → 409', async () => {
    const { service, prisma } = setup();
    prisma.lotNotes.findUnique.mockResolvedValue(lotContexte(null, 'GRAND_CONSEIL'));
    await expect(service.deposer(depot(), ETUDIANT)).rejects.toBeInstanceOf(ConflictException);
  });

  it('période close (échéance dépassée) → 409, aucune écriture', async () => {
    const { service, prisma } = setup({ dureeJours: 1 });
    await expect(service.deposer(depot(), ETUDIANT)).rejects.toThrow(/close/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('note visée hors des notes de l’étudiant dans ce lot → 404', async () => {
    const { service, prisma } = setup();
    prisma.noteEtudiant.findFirst.mockResolvedValue(null);
    await expect(service.deposer(depot({ noteId: 'autre' }), ETUDIANT)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('réclamation déjà en cours sur ce lot → 409, rien n’est créé', async () => {
    const { service, prisma, notifications } = setup();
    prisma.reclamationNotes.findFirst.mockResolvedValue({ id: 'rec-0' });
    await expect(service.deposer(depot(), ETUDIANT)).rejects.toThrow(/rec-0/);
    expect(prisma.reclamationNotes.create).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });

  it('réclamation sur le lot entier : noteId nul, aucune vérification de note', async () => {
    const { service, prisma } = setup();
    await service.deposer(depot(), ETUDIANT);
    expect(prisma.noteEtudiant.findFirst).not.toHaveBeenCalled();
    expect(prisma.reclamationNotes.create.mock.calls[0][0].data.noteId).toBeNull();
  });

  it('aucun compte de la section désigné : réclamation enregistrée, aucune notification', async () => {
    const { service, prisma, decideurs, notifications } = setup();
    decideurs.destinataires.mockResolvedValue([]);
    await service.deposer(depot(), ETUDIANT);
    expect(prisma.reclamationNotes.create).toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });
});

describe('ReclamationsNotesService — lectures (N-05)', () => {
  it('mesReclamations : ses réclamations, plus récentes d’abord, lecture journalisée', async () => {
    const { service, prisma, audit } = setup();
    const page = await service.mesReclamations(PAGE, ETUDIANT);
    const args = prisma.reclamationNotes.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ etudiantId: 'etu-1' });
    expect(args.orderBy).toEqual([{ deposeeLe: 'desc' }, { id: 'asc' }]);
    expect(page.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
    expect(audit.recordConsultation).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ entity: 'Etudiant', entityId: 'etu-1' }),
    );
  });

  it('mesReclamations sans fiche étudiant : liste vide', async () => {
    const { service, prisma } = setup();
    prisma.etudiant.findUnique.mockResolvedValue(null);
    await expect(service.mesReclamations(PAGE, ETUDIANT)).resolves.toMatchObject({ data: [] });
    expect(prisma.reclamationNotes.findMany).not.toHaveBeenCalled();
  });

  it('lister (section) : lots couverts à l’étape SECTION, plus anciennes d’abord, consultation journalisée', async () => {
    const { service, prisma, decideurs, audit } = setup();
    await service.lister({ ...PAGE, statut: StatutReclamationNotes.DEPOSEE }, CHEF);
    expect(decideurs.filtreCouvertureEtape).toHaveBeenCalledWith(CHEF, 'SECTION');
    const args = prisma.reclamationNotes.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      statut: 'DEPOSEE',
      lotId: undefined,
      lot: { coursClasse: { classe: { filiereId: { in: ['fil-1'] } } } },
    });
    expect(args.orderBy).toEqual([{ deposeeLe: 'asc' }, { id: 'asc' }]);
    expect(audit.recordConsultation).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ entity: 'ReclamationNotes', entityId: '*' }),
    );
  });

  it('lister (section sans périmètre) : liste vide sans requête', async () => {
    const { service, prisma, decideurs } = setup();
    decideurs.filtreCouvertureEtape.mockResolvedValue(null);
    await expect(service.lister(PAGE, CHEF)).resolves.toMatchObject({ data: [] });
    expect(prisma.reclamationNotes.findMany).not.toHaveBeenCalled();
  });

  it('lister (DGA Études) : toutes les réclamations, sans filtre de lot', async () => {
    const { service, prisma, decideurs } = setup();
    await service.lister({ ...PAGE, lotId: LOT_ID }, DGA);
    expect(decideurs.filtreCouvertureEtape).not.toHaveBeenCalled();
    expect(prisma.reclamationNotes.findMany.mock.calls[0][0].where).toEqual({ statut: undefined, lotId: LOT_ID });
  });

  it('findOne : l’auteur, la DGA et la section habilitée lisent ; tout autre compte reçoit 404', async () => {
    const { service, decideurs, audit, prisma } = setup();
    await expect(service.findOne(RECL_ID, ETUDIANT)).resolves.toMatchObject({ id: RECL_ID });
    await expect(service.findOne(RECL_ID, DGA)).resolves.toMatchObject({ id: RECL_ID });
    expect(decideurs.habilitation).not.toHaveBeenCalled();
    await expect(service.findOne(RECL_ID, CHEF)).resolves.toMatchObject({ id: RECL_ID });
    expect(decideurs.habilitation).toHaveBeenCalledWith(CHEF, expect.objectContaining({ id: LOT_ID }), 'SECTION');

    decideurs.habilitation.mockResolvedValue({ habilite: false, raison: 'Hors périmètre' });
    await expect(service.findOne(RECL_ID, CHEF)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.findOne(RECL_ID, { id: 'autre-etu', roles: ['ETUDIANT'] })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(audit.recordConsultation).toHaveBeenCalledTimes(3);
    expect(prisma.reclamationNotes.findUnique.mock.calls[0][0].select.lot.select.coursClasse.select.cours.select).toEqual(
      expect.objectContaining({ enseignant: expect.anything() }),
    );
  });
});

describe('ReclamationsNotesService.decider (N-05)', () => {
  const decision = (overrides: Record<string, unknown> = {}) => ({
    decision: StatutReclamationNotes.FONDEE as 'FONDEE',
    motif: 'Erreur de report',
    version: 1,
    ...overrides,
  });

  it('décision : verrou optimiste, historique, audit sans motif, étudiant notifié', async () => {
    const { service, prisma, audit, notifications } = setup();

    await service.decider(RECL_ID, decision(), CHEF);

    const update = prisma.reclamationNotes.updateMany.mock.calls[0][0];
    expect(update.where).toEqual({ id: RECL_ID, version: 1, statut: 'DEPOSEE' });
    expect(update.data).toEqual(
      expect.objectContaining({
        statut: 'FONDEE',
        deciderId: CHEF.id,
        motifDecision: 'Erreur de report',
        version: { increment: 1 },
      }),
    );
    expect(update.data.decideeLe).toBeInstanceOf(Date);
    expect(prisma.evenementReclamationNotes.create).toHaveBeenCalledWith({
      data: { reclamationId: RECL_ID, statut: 'FONDEE', acteurId: CHEF.id, commentaire: 'Erreur de report' },
    });
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'UPDATE',
      entity: 'ReclamationNotes',
      entityId: RECL_ID,
      actorId: CHEF.id,
      details: { lotId: LOT_ID, statut: 'FONDEE', role: 'CHEF_SECTION', version: 2 },
    });
    const notification = notifications.notifier.mock.calls[0][1];
    expect(notification.destinataireIds).toEqual([ETUDIANT.id]);
    expect(notification.lien).toBe(`/etudiant/reclamations/${RECL_ID}`);
    expect(notification.message).toContain('correction formelle');
    expect(notification.message).not.toContain('Erreur de report');
  });

  it('non habilité (hors périmètre, titulaire) → 403, aucune écriture', async () => {
    const { service, prisma, decideurs } = setup();
    decideurs.habilitation.mockResolvedValue({ habilite: false, raison: 'Séparation des rôles' });
    await expect(service.decider(RECL_ID, decision(), CHEF)).rejects.toThrow(
      new ForbiddenException('Séparation des rôles'),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('déjà décidée → 409 ; version lue différente → 409', async () => {
    const { service, prisma } = setup();
    prisma.reclamationNotes.findUnique.mockResolvedValueOnce(reclamationRow({ statut: 'NON_FONDEE' }));
    await expect(service.decider(RECL_ID, decision(), CHEF)).rejects.toThrow(/déjà été décidée/);
    await expect(service.decider(RECL_ID, decision({ version: 4 }), CHEF)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('décision concurrente (aucune ligne mise à jour) → 409, ni historique ni notification', async () => {
    const { service, prisma, notifications } = setup();
    prisma.reclamationNotes.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.decider(RECL_ID, decision(), CHEF)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.evenementReclamationNotes.create).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });

  it('non fondée : message sans correction', async () => {
    const { service, notifications } = setup();
    await service.decider(RECL_ID, decision({ decision: 'NON_FONDEE' }), CHEF);
    expect(notifications.notifier.mock.calls[0][1].message).toContain('non fondée');
  });

  it('réclamation introuvable → 404', async () => {
    const { service, prisma } = setup();
    prisma.reclamationNotes.findUnique.mockResolvedValue(null);
    await expect(service.decider(RECL_ID, decision(), CHEF)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ReclamationsNotesService.etatLot (N-05)', () => {
  const groupes = (deposees: number, fondees: number, nonFondees = 0) =>
    [
      { statut: 'DEPOSEE', _count: { _all: deposees } },
      { statut: 'FONDEE', _count: { _all: fondees } },
      { statut: 'NON_FONDEE', _count: { _all: nonFondees } },
    ].filter((g) => g._count._all > 0);

  it('personnel : périmètre contrôlé, période ouverte, non clôturé, compteurs', async () => {
    const { service, prisma, lots } = setup();
    prisma.reclamationNotes.groupBy.mockResolvedValue(groupes(1, 0, 2));

    const etat = await service.etatLot(LOT_ID, CHEF);

    expect(lots.findResumeDansPerimetre).toHaveBeenCalledWith(LOT_ID, CHEF, ROLES_ETAT_SANS_RESTRICTION);
    expect(ROLES_ETAT_SANS_RESTRICTION).toEqual(['DGA_ETUDES', 'DIRECTEUR_GENERAL', 'SCOLARITE']);
    expect(etat).toMatchObject({
      lotId: LOT_ID,
      dureeJours: 15,
      periodeOuverte: true,
      cloture: false,
      reclamations: { deposees: 1, fondees: 0, nonFondees: 2 },
    });
  });

  it.each([
    [0, 0, true],
    [1, 0, false],
    [0, 1, false],
  ])('période terminée, %i à instruire, %i fondée(s) : clôturé = %s', async (deposees, fondees, cloture) => {
    const { service, prisma } = setup({ dureeJours: 1 });
    prisma.reclamationNotes.groupBy.mockResolvedValue(groupes(deposees, fondees));
    await expect(service.etatLot(LOT_ID, DGA)).resolves.toMatchObject({ periodeOuverte: false, cloture });
  });

  it('étudiant : seulement un lot qui lui a été communiqué, sans compteurs', async () => {
    const { service, prisma, lots } = setup();
    await expect(service.etatLot(LOT_ID, ETUDIANT)).resolves.toMatchObject({ reclamations: null });
    expect(lots.findResumeDansPerimetre).not.toHaveBeenCalled();

    prisma.communicationNotesEtudiant.findUnique.mockResolvedValue(null);
    await expect(service.etatLot(LOT_ID, ETUDIANT)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lot non publié → 409', async () => {
    const { service, prisma } = setup();
    prisma.lotNotes.findUnique.mockResolvedValue(lotContexte(null, 'GRAND_CONSEIL'));
    await expect(service.etatLot(LOT_ID, DGA)).rejects.toBeInstanceOf(ConflictException);
  });
});
