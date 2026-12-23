import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  EtapeCircuitNotes,
  Prisma,
  SessionNotes,
  StatutCorrectionNotes,
  StatutReclamationNotes,
  TypeEpreuve,
} from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import type { NotificationsService } from '../../notifications/notifications.service';
import type { DecideursCircuitNotesService, LotContexte } from '../lot-notes/decideurs-circuit-notes.service';
import type { LotNotesService } from '../lot-notes/lot-notes.service';
import { ROLES_DEPOT_SANS_RESTRICTION } from '../lot-notes/publication-notes.service';
import { CorrectionNotesService } from './correction-notes.service';
import type { HabilitationsCorrectionNotesService } from './habilitations-correction-notes.service';

const LOT_ID = 'lot-1';
const CORRECTION_ID = 'corr-1';
const TITULAIRE = { id: 'user-titulaire', roles: ['ENSEIGNANT'] };
const DG = { id: 'user-dg', roles: ['DIRECTEUR_GENERAL'] };
const PAGE = { page: 1, limit: 20 };
const N1 = '11111111-1111-4111-8111-111111111111';
const N2 = '22222222-2222-4222-8222-222222222222';
const RECLAMATION_ID = '33333333-3333-4333-8333-333333333333';
const MIS_A_DISPOSITION = new Date('2026-12-22T15:00:00.000Z');
const CONSULTE = new Date('2026-12-22T18:00:00.000Z');

function makeLot(etape: EtapeCircuitNotes = EtapeCircuitNotes.PUBLIE): LotContexte {
  return {
    id: LOT_ID,
    etapeCourante: etape,
    version: 7,
    coursClasseId: 'cc-1',
    anneeId: 'annee-1',
    session: SessionNotes.NORMALE,
    coursClasse: {
      cours: {
        codeCours: 'SEDU-101',
        titre: 'Psychologie',
        enseignant: { personnel: { userId: TITULAIRE.id } },
      },
      classe: {
        libelle: 'L1 A',
        filiere: { id: 'fil-1', departementId: 'dep-1', section: { id: 'sec-1', departementId: 'dep-1' } },
      },
    },
    anneeUniversitaire: { libelle: '2026-2027' },
  };
}

/** Ligne de détail telle que la renvoie CORRECTION_SELECT. */
function makeDetail(overrides: Record<string, unknown> = {}) {
  return {
    id: CORRECTION_ID,
    lotId: LOT_ID,
    demandeurId: TITULAIRE.id,
    motif: 'Erreur de report',
    reclamationId: null,
    statut: StatutCorrectionNotes.EN_ATTENTE,
    version: 1,
    decideurId: null,
    motifDecision: null,
    decideLe: null,
    numeroRectificatif: null,
    createdAt: MIS_A_DISPOSITION,
    demandeur: { nom: 'Diallo', prenom: 'Awa' },
    decideur: null,
    lot: {
      session: SessionNotes.NORMALE,
      coursClasse: { cours: { codeCours: 'SEDU-101', titre: 'Psychologie' }, classe: { libelle: 'L1 A' } },
      anneeUniversitaire: { libelle: '2026-2027' },
    },
    lignes: [
      {
        noteEtudiantId: N1,
        ancienneValeur: new Prisma.Decimal('8'),
        nouvelleValeur: new Prisma.Decimal('12.5'),
        noteEtudiant: {
          epreuve: { type: TypeEpreuve.EXAMEN },
          inscription: {
            etudiant: {
              id: 'etu-1',
              matriculeUnique: 'MAT-1',
              utilisateur: { nom: 'Bah', prenom: 'Ibrahima' },
            },
          },
        },
      },
    ],
    ...overrides,
  };
}

/** Demande telle que la renvoie CORRECTION_A_DECIDER_SELECT. */
function makeADecider(overrides: Record<string, unknown> = {}) {
  const ligne = (noteEtudiantId: string, etudiantId: string, ancienne: string, nouvelle: string) => ({
    noteEtudiantId,
    ancienneValeur: new Prisma.Decimal(ancienne),
    nouvelleValeur: new Prisma.Decimal(nouvelle),
    noteEtudiant: { inscription: { etudiant: { id: etudiantId, userId: `user-${etudiantId}` } } },
  });
  return {
    id: CORRECTION_ID,
    lotId: LOT_ID,
    demandeurId: TITULAIRE.id,
    motif: 'Erreur de report',
    statut: StatutCorrectionNotes.EN_ATTENTE,
    version: 1,
    reclamationId: null,
    reclamation: null,
    lot: makeLot(),
    lignes: [ligne(N1, 'etu-1', '8', '12.5'), ligne(N2, 'etu-1', '10', '11')],
    ...overrides,
  };
}

function setup() {
  const prisma = {
    lotNotes: {
      findUnique: jest.fn().mockResolvedValue(makeLot()),
      update: jest.fn().mockResolvedValue({ versionRectificative: 1 }),
    },
    noteEtudiant: {
      findMany: jest.fn().mockResolvedValue([
        { id: N1, noteBrute: new Prisma.Decimal('8') },
        { id: N2, noteBrute: new Prisma.Decimal('10') },
      ]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    noteEtudiantHistory: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
    ligneCorrectionNotes: { count: jest.fn().mockResolvedValue(0) },
    correctionNotes: {
      create: jest.fn().mockResolvedValue({ id: CORRECTION_ID }),
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    communicationNotesEtudiant: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'com-1', misADispositionLe: MIS_A_DISPOSITION, consulteLe: CONSULTE }]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    reclamationNotes: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    evenementReclamationNotes: { create: jest.fn().mockResolvedValue({}) },
    auditLog: { create: jest.fn().mockResolvedValue({}), createMany: jest.fn().mockResolvedValue({}) },
    // Réclamation citée, lue sous verrou : fondée, sur le lot de la demande.
    $queryRaw: jest.fn().mockResolvedValue([{ lotId: LOT_ID, statut: StatutReclamationNotes.FONDEE }]),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(prisma));
  // Lecture de la demande à décider (1er appel) puis du détail renvoyé.
  prisma.correctionNotes.findUnique.mockImplementation((args: { select: Record<string, unknown> }) =>
    Promise.resolve('decideur' in args.select ? makeDetail() : makeADecider()),
  );

  const audit = new AuditService();
  jest.spyOn(audit, 'record');
  jest.spyOn(audit, 'recordMany');
  jest.spyOn(audit, 'recordConsultation');
  const notifications = { notifier: jest.fn().mockResolvedValue(undefined) };
  const habilitations = {
    rolesDemande: jest.fn().mockReturnValue(['ENSEIGNANT', 'CHEF_SECTION']),
    rolesDecision: jest.fn().mockReturnValue(['DIRECTEUR_GENERAL']),
    habilitationDemande: jest.fn().mockResolvedValue({ habilite: true, role: 'ENSEIGNANT' }),
    habilitationDecision: jest.fn().mockResolvedValue({ habilite: true, role: 'DIRECTEUR_GENERAL' }),
    destinatairesDecision: jest.fn().mockResolvedValue([DG.id]),
  };
  const decideurs = { destinatairesDepot: jest.fn().mockResolvedValue(['user-scolarite']) };
  const lots = { findResumeDansPerimetre: jest.fn().mockResolvedValue({ id: LOT_ID }) };
  const service = new CorrectionNotesService(
    prisma as never,
    audit,
    notifications as unknown as NotificationsService,
    habilitations as unknown as HabilitationsCorrectionNotesService,
    decideurs as unknown as DecideursCircuitNotesService,
    lots as unknown as LotNotesService,
  );
  return { service, prisma, audit, notifications, habilitations, decideurs, lots };
}

const demande = (overrides: Record<string, unknown> = {}) => ({
  lotId: LOT_ID,
  motif: '  Erreur de report  ',
  lignes: [
    { noteEtudiantId: N1, nouvelleValeur: 12.5 },
    { noteEtudiantId: N2, nouvelleValeur: 11 },
  ],
  ...overrides,
});

describe('CorrectionNotesService.demander (N-06)', () => {
  it('crée la demande avec les valeurs courantes relevées, audite et notifie les décideurs', async () => {
    const { service, prisma, audit, notifications } = setup();

    const resultat = await service.demander(demande({ reclamationId: RECLAMATION_ID }), TITULAIRE);

    expect(prisma.correctionNotes.create).toHaveBeenCalledWith({
      data: {
        lotId: LOT_ID,
        demandeurId: TITULAIRE.id,
        motif: 'Erreur de report',
        reclamationId: RECLAMATION_ID,
        lignes: {
          create: [
            { noteEtudiantId: N1, ancienneValeur: new Prisma.Decimal('8'), nouvelleValeur: 12.5 },
            { noteEtudiantId: N2, ancienneValeur: new Prisma.Decimal('10'), nouvelleValeur: 11 },
          ],
        },
      },
      select: { id: true },
    });
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'CREATE',
      entity: 'CorrectionNotes',
      entityId: CORRECTION_ID,
      actorId: TITULAIRE.id,
      details: { lotId: LOT_ID, nombreNotes: 2, role: 'ENSEIGNANT', reclamationId: RECLAMATION_ID },
    });
    expect(notifications.notifier).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        destinataireIds: [DG.id],
        lien: `/pedagogie/corrections-notes/${CORRECTION_ID}`,
        entity: 'CorrectionNotes',
      }),
      TITULAIRE.id,
    );
    // Ni motif ni valeur de note dans la notification.
    const message = notifications.notifier.mock.calls[0][1].message as string;
    expect(message).not.toContain('Erreur de report');
    expect(message).not.toContain('12.5');
    expect(resultat.lignes[0]).toMatchObject({ ancienneValeur: 8, nouvelleValeur: 12.5, matricule: 'MAT-1' });
  });

  it('lot introuvable : 404', async () => {
    const { service, prisma } = setup();
    prisma.lotNotes.findUnique.mockResolvedValue(null);
    await expect(service.demander(demande(), TITULAIRE)).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([EtapeCircuitNotes.SAISIE_ENSEIGNANT, EtapeCircuitNotes.SECTION, EtapeCircuitNotes.GRAND_CONSEIL])(
    'lot non publié (%s) : 409, aucune écriture',
    async (etape) => {
      const { service, prisma } = setup();
      prisma.lotNotes.findUnique.mockResolvedValue(makeLot(etape));
      await expect(service.demander(demande(), TITULAIRE)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('appelant non habilité : 403 avec la raison', async () => {
    const { service, habilitations, prisma } = setup();
    habilitations.habilitationDemande.mockResolvedValue({ habilite: false, raison: 'Hors périmètre' });
    await expect(service.demander(demande(), { id: 'x', roles: ['ENSEIGNANT'] })).rejects.toThrow(
      new ForbiddenException('Hors périmètre'),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('même note deux fois : 400', async () => {
    const { service } = setup();
    const lignes = [
      { noteEtudiantId: N1, nouvelleValeur: 12 },
      { noteEtudiantId: N1, nouvelleValeur: 13 },
    ];
    await expect(service.demander(demande({ lignes }), TITULAIRE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('motif blanc : 400', async () => {
    const { service } = setup();
    await expect(service.demander(demande({ motif: '   ' }), TITULAIRE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('note hors du lot : 400, filtre du lot appliqué', async () => {
    const { service, prisma } = setup();
    prisma.noteEtudiant.findMany.mockResolvedValue([{ id: N1, noteBrute: new Prisma.Decimal('8') }]);
    await expect(service.demander(demande(), TITULAIRE)).rejects.toThrow('1 note(s) introuvable(s)');
    expect(prisma.noteEtudiant.findMany.mock.calls[0][0].where.AND[1]).toEqual({
      epreuve: { coursClasseId: 'cc-1', type: { not: TypeEpreuve.RATTRAPAGE } },
      inscription: { anneeId: 'annee-1' },
    });
    expect(prisma.correctionNotes.create).not.toHaveBeenCalled();
  });

  it('valeur identique à la valeur actuelle : 400', async () => {
    const { service, prisma } = setup();
    const lignes = [{ noteEtudiantId: N1, nouvelleValeur: 8 }];
    prisma.noteEtudiant.findMany.mockResolvedValue([{ id: N1, noteBrute: new Prisma.Decimal('8') }]);
    await expect(service.demander(demande({ lignes }), TITULAIRE)).rejects.toThrow('identique');
  });

  it('note déjà visée par une demande en attente : 409', async () => {
    const { service, prisma } = setup();
    prisma.ligneCorrectionNotes.count.mockResolvedValue(1);
    await expect(service.demander(demande(), TITULAIRE)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.correctionNotes.create).not.toHaveBeenCalled();
  });

  it('sans réclamation citée : aucune lecture de réclamation', async () => {
    const { service, prisma } = setup();
    await service.demander(demande(), TITULAIRE);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    expect(prisma.correctionNotes.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ reclamationId: null }) }),
    );
  });

  it('réclamation citée introuvable ou d’un autre lot : 400, rien créé', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.demander(demande({ reclamationId: RECLAMATION_ID }), TITULAIRE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    prisma.$queryRaw.mockResolvedValueOnce([{ lotId: 'autre-lot', statut: StatutReclamationNotes.FONDEE }]);
    await expect(service.demander(demande({ reclamationId: RECLAMATION_ID }), TITULAIRE)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.correctionNotes.create).not.toHaveBeenCalled();
  });

  it.each([StatutReclamationNotes.DEPOSEE, StatutReclamationNotes.NON_FONDEE, StatutReclamationNotes.CORRIGEE])(
    'réclamation citée %s (non fondée ou déjà soldée) : 409',
    async (statut) => {
      const { service, prisma } = setup();
      prisma.$queryRaw.mockResolvedValueOnce([{ lotId: LOT_ID, statut }]);
      await expect(
        service.demander(demande({ reclamationId: RECLAMATION_ID }), TITULAIRE),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.correctionNotes.create).not.toHaveBeenCalled();
    },
  );

  it('réclamation déjà citée par une demande en attente : 409', async () => {
    const { service, prisma } = setup();
    prisma.correctionNotes.count.mockResolvedValueOnce(1);
    await expect(service.demander(demande({ reclamationId: RECLAMATION_ID }), TITULAIRE)).rejects.toThrow(
      'cite déjà cette réclamation',
    );
    expect(prisma.correctionNotes.count).toHaveBeenCalledWith({
      where: { reclamationId: RECLAMATION_ID, statut: StatutCorrectionNotes.EN_ATTENTE },
    });
    expect(prisma.correctionNotes.create).not.toHaveBeenCalled();
  });

  it('aucun décideur désigné : la demande est créée sans notification', async () => {
    const { service, habilitations, notifications, prisma } = setup();
    habilitations.destinatairesDecision.mockResolvedValue([]);
    await service.demander(demande(), TITULAIRE);
    expect(prisma.correctionNotes.create).toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });
});

describe('CorrectionNotesService.decider (N-06)', () => {
  const approbation = { decision: StatutCorrectionNotes.APPROUVEE, version: 1 } as const;
  const refus = { decision: StatutCorrectionNotes.REFUSEE, version: 1, motif: ' Pièce manquante ' } as const;

  it('approbation : numéro rectificatif, verrou optimiste, notes, historique, communication, audit', async () => {
    const { service, prisma, audit } = setup();

    await service.decider(CORRECTION_ID, approbation, DG);

    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { timeout: 20_000 });
    expect(prisma.lotNotes.update).toHaveBeenCalledWith({
      where: { id: LOT_ID },
      data: { versionRectificative: { increment: 1 } },
      select: { versionRectificative: true },
    });
    expect(prisma.correctionNotes.updateMany).toHaveBeenCalledWith({
      where: { id: CORRECTION_ID, version: 1, statut: StatutCorrectionNotes.EN_ATTENTE },
      data: expect.objectContaining({
        statut: StatutCorrectionNotes.APPROUVEE,
        version: { increment: 1 },
        decideurId: DG.id,
        motifDecision: null,
        numeroRectificatif: 1,
      }),
    });
    // Comparaison et écriture en une requête, note par note.
    expect(prisma.noteEtudiant.updateMany).toHaveBeenCalledWith({
      where: { id: N1, noteBrute: new Prisma.Decimal('8') },
      data: { noteBrute: new Prisma.Decimal('12.5') },
    });
    expect(prisma.noteEtudiant.updateMany).toHaveBeenCalledTimes(2);
    expect(prisma.noteEtudiantHistory.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          noteEtudiantId: N1,
          modifieParId: TITULAIRE.id,
          motif: `Version rectificative n° 1 (correction ${CORRECTION_ID}) : Erreur de report`,
        }),
        expect.objectContaining({ noteEtudiantId: N2 }),
      ],
    });
    // Un seul étudiant concerné par les deux notes.
    expect(prisma.communicationNotesEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { lotId: LOT_ID, etudiantId: { in: ['etu-1'] } } }),
    );
    expect(prisma.communicationNotesEtudiant.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['com-1'] } },
      data: { misADispositionLe: expect.any(Date), consulteLe: null },
    });
    expect(audit.recordMany).toHaveBeenCalledWith(prisma, [
      expect.objectContaining({
        entity: 'CommunicationNotesEtudiant',
        entityId: 'com-1',
        details: expect.objectContaining({
          ancienneMiseADisposition: MIS_A_DISPOSITION.toISOString(),
          ancienneConsultation: CONSULTE.toISOString(),
        }),
      }),
    ]);
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'UPDATE',
      entity: 'LotNotes',
      entityId: LOT_ID,
      actorId: DG.id,
      details: { correctionId: CORRECTION_ID, versionRectificative: 1, nombreNotes: 2 },
    });
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'UPDATE',
      entity: 'CorrectionNotes',
      entityId: CORRECTION_ID,
      actorId: DG.id,
      details: {
        decision: StatutCorrectionNotes.APPROUVEE,
        role: 'DIRECTEUR_GENERAL',
        version: 2,
        numeroRectificatif: 1,
        nombreNotes: 2,
      },
    });
  });

  it('approbation : notifie le demandeur, les étudiants et les destinataires du dépôt', async () => {
    const { service, prisma, notifications, decideurs } = setup();

    await service.decider(CORRECTION_ID, approbation, DG);

    const appels = notifications.notifier.mock.calls.map((call) => call[1]);
    expect(appels.map((n) => n.destinataireIds)).toEqual([
      [TITULAIRE.id],
      ['user-etu-1'],
      ['user-scolarite'],
    ]);
    expect(appels[1]).toMatchObject({ titre: 'Notes rectifiées', lien: '/etudiant/resultats' });
    expect(appels[2]).toMatchObject({ lien: `/pedagogie/lots-notes/${LOT_ID}/depot` });
    expect(decideurs.destinatairesDepot).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ id: LOT_ID }),
    );
  });

  it('approbation d’une demande qui cite une réclamation : réclamation soldée, historique, audit, auteur notifié', async () => {
    const { service, prisma, audit, notifications } = setup();
    prisma.correctionNotes.findUnique.mockImplementation((args: { select: Record<string, unknown> }) =>
      Promise.resolve(
        'decideur' in args.select
          ? makeDetail({ reclamationId: RECLAMATION_ID })
          : makeADecider({
              reclamationId: RECLAMATION_ID,
              reclamation: { etudiant: { userId: 'user-etu-2' } },
            }),
      ),
    );

    await service.decider(CORRECTION_ID, approbation, DG);

    expect(prisma.reclamationNotes.updateMany).toHaveBeenCalledWith({
      where: { id: RECLAMATION_ID, statut: StatutReclamationNotes.FONDEE },
      data: { statut: StatutReclamationNotes.CORRIGEE, version: { increment: 1 } },
    });
    expect(prisma.evenementReclamationNotes.create).toHaveBeenCalledWith({
      data: {
        reclamationId: RECLAMATION_ID,
        statut: StatutReclamationNotes.CORRIGEE,
        acteurId: DG.id,
        commentaire: `Correction ${CORRECTION_ID}, version rectificative n° 1`,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'UPDATE',
      entity: 'ReclamationNotes',
      entityId: RECLAMATION_ID,
      actorId: DG.id,
      details: { statut: StatutReclamationNotes.CORRIGEE, correctionId: CORRECTION_ID, numeroRectificatif: 1 },
    });
    // L'auteur de la réclamation est prévenu même sans note rectifiée.
    const etudiants = notifications.notifier.mock.calls.map((call) => call[1]).find((n) => n.titre === 'Notes rectifiées');
    expect(etudiants?.destinataireIds).toEqual(['user-etu-1', 'user-etu-2']);
  });

  it('réclamation citée qui n’est plus fondée à l’approbation : 409, aucune notification', async () => {
    const { service, prisma, notifications } = setup();
    prisma.correctionNotes.findUnique.mockImplementation(() =>
      Promise.resolve(
        makeADecider({ reclamationId: RECLAMATION_ID, reclamation: { etudiant: { userId: 'user-etu-2' } } }),
      ),
    );
    prisma.reclamationNotes.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.decider(CORRECTION_ID, approbation, DG)).rejects.toThrow("n'est plus fondée");
    expect(prisma.evenementReclamationNotes.create).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });

  it('approbation sans réclamation citée : aucune écriture de réclamation', async () => {
    const { service, prisma } = setup();
    await service.decider(CORRECTION_ID, approbation, DG);
    expect(prisma.reclamationNotes.updateMany).not.toHaveBeenCalled();
    expect(prisma.evenementReclamationNotes.create).not.toHaveBeenCalled();
  });

  it('refus motivé : aucune note, aucun numéro rectificatif, seul le demandeur est notifié', async () => {
    const { service, prisma, notifications } = setup();

    await service.decider(CORRECTION_ID, refus, DG);

    expect(prisma.lotNotes.update).not.toHaveBeenCalled();
    expect(prisma.correctionNotes.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          statut: StatutCorrectionNotes.REFUSEE,
          motifDecision: 'Pièce manquante',
          numeroRectificatif: null,
        }),
      }),
    );
    expect(prisma.noteEtudiant.updateMany).not.toHaveBeenCalled();
    expect(prisma.noteEtudiantHistory.createMany).not.toHaveBeenCalled();
    expect(prisma.communicationNotesEtudiant.updateMany).not.toHaveBeenCalled();
    expect(notifications.notifier).toHaveBeenCalledTimes(1);
    expect(notifications.notifier.mock.calls[0][1].titre).toBe('Correction de notes refusée');
  });

  it('refus sans motif : 400, aucune transaction', async () => {
    const { service, prisma } = setup();
    await expect(
      service.decider(CORRECTION_ID, { decision: StatutCorrectionNotes.REFUSEE, version: 1, motif: ' ' }, DG),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('demande introuvable : 404', async () => {
    const { service, prisma } = setup();
    prisma.correctionNotes.findUnique.mockResolvedValue(null);
    await expect(service.decider(CORRECTION_ID, approbation, DG)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('demande déjà décidée : 409', async () => {
    const { service, prisma } = setup();
    prisma.correctionNotes.findUnique.mockResolvedValue(
      makeADecider({ statut: StatutCorrectionNotes.APPROUVEE }),
    );
    await expect(service.decider(CORRECTION_ID, approbation, DG)).rejects.toThrow('déjà été décidée');
  });

  it('décideur non habilité (ex. demandeur lui-même) : 403', async () => {
    const { service, habilitations, prisma } = setup();
    habilitations.habilitationDecision.mockResolvedValue({ habilite: false, raison: 'Propre demande' });
    await expect(service.decider(CORRECTION_ID, approbation, DG)).rejects.toBeInstanceOf(ForbiddenException);
    expect(habilitations.habilitationDecision).toHaveBeenCalledWith(
      DG,
      expect.objectContaining({ id: LOT_ID }),
      TITULAIRE.id,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('version périmée : 409 avant toute écriture', async () => {
    const { service, prisma } = setup();
    await expect(service.decider(CORRECTION_ID, { ...approbation, version: 3 }, DG)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('course perdue sur le verrou optimiste : 409, rien appliqué', async () => {
    const { service, prisma } = setup();
    prisma.correctionNotes.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.decider(CORRECTION_ID, approbation, DG)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.noteEtudiant.updateMany).not.toHaveBeenCalled();
  });

  it('note modifiée depuis la demande : 409 (demande obsolète), sans réessai', async () => {
    const { service, prisma, notifications } = setup();
    prisma.noteEtudiant.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    await expect(service.decider(CORRECTION_ID, approbation, DG)).rejects.toThrow('obsolète');
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.noteEtudiantHistory.createMany).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });

  it('aucune preuve de communication : pas de mise à jour ni d’audit de communication', async () => {
    const { service, prisma, audit } = setup();
    prisma.communicationNotesEtudiant.findMany.mockResolvedValue([]);
    await service.decider(CORRECTION_ID, approbation, DG);
    expect(prisma.communicationNotesEtudiant.updateMany).not.toHaveBeenCalled();
    expect(audit.recordMany).not.toHaveBeenCalled();
  });
});

describe('CorrectionNotesService — lectures (N-06)', () => {
  it('findADecider : en attente, hors propres demandes et propres cours, plus anciennes d’abord, audité', async () => {
    const { service, prisma, audit } = setup();
    prisma.correctionNotes.findMany.mockResolvedValue([makeDetail()]);
    prisma.correctionNotes.count.mockResolvedValue(1);

    const resultat = await service.findADecider(PAGE, DG);

    expect(prisma.correctionNotes.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          statut: StatutCorrectionNotes.EN_ATTENTE,
          demandeurId: { not: DG.id },
          lot: { coursClasse: { cours: { enseignant: { personnel: { userId: { not: DG.id } } } } } },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: 0,
        take: 20,
      }),
    );
    expect(resultat.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
    expect(audit.recordConsultation).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ entity: 'CorrectionNotes', entityId: '*' }),
    );
  });

  it('findADecider : sans rôle de décision, liste vide sans lecture', async () => {
    const { service, prisma } = setup();
    const resultat = await service.findADecider(PAGE, { id: 'adm', roles: ['ADMIN'] });
    expect(resultat).toEqual({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } });
    expect(prisma.correctionNotes.findMany).not.toHaveBeenCalled();
  });

  it('findByLot : périmètre du dépôt vérifié, plus récentes d’abord, audité sur le lot', async () => {
    const { service, prisma, audit, lots } = setup();
    const user = { id: 'chef', roles: ['CHEF_DEPARTEMENT'] };

    await service.findByLot({ lotId: LOT_ID, page: 2, limit: 10 }, user);

    expect(lots.findResumeDansPerimetre).toHaveBeenCalledWith(LOT_ID, user, ROLES_DEPOT_SANS_RESTRICTION);
    expect(prisma.correctionNotes.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { lotId: LOT_ID },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: 10,
        take: 10,
      }),
    );
    expect(audit.recordConsultation).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({ entity: 'LotNotes', entityId: LOT_ID }),
    );
  });

  it('findByLot : lot hors périmètre, la 404 remonte sans lecture', async () => {
    const { service, prisma, lots } = setup();
    lots.findResumeDansPerimetre.mockRejectedValue(new NotFoundException());
    await expect(
      service.findByLot({ lotId: LOT_ID, ...PAGE }, { id: 'x', roles: ['CHEF_DEPARTEMENT'] }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.correctionNotes.findMany).not.toHaveBeenCalled();
  });

  it('findOne : le demandeur et un décideur lisent sans contrôle de périmètre', async () => {
    const { service, lots, audit, prisma } = setup();
    await service.findOne(CORRECTION_ID, TITULAIRE);
    await service.findOne(CORRECTION_ID, DG);
    expect(lots.findResumeDansPerimetre).not.toHaveBeenCalled();
    expect(audit.recordConsultation).toHaveBeenCalledWith(prisma, {
      entity: 'CorrectionNotes',
      entityId: CORRECTION_ID,
      actorId: DG.id,
      details: { lotId: LOT_ID },
    });
  });

  it('findOne : un autre lecteur hors périmètre reçoit 404 sur la demande, sans audit', async () => {
    const { service, lots, audit } = setup();
    lots.findResumeDansPerimetre.mockRejectedValue(new NotFoundException('Lot introuvable'));
    await expect(service.findOne(CORRECTION_ID, { id: 'chef', roles: ['CHEF_DEPARTEMENT'] })).rejects.toThrow(
      `Demande de correction introuvable (id: ${CORRECTION_ID})`,
    );
    expect(audit.recordConsultation).not.toHaveBeenCalled();
  });
});
