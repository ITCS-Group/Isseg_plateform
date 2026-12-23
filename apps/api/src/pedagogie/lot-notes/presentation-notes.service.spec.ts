import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EtapeCircuitNotes, Prisma, SessionNotes, TypeEpreuve } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import type { NotificationsService } from '../../notifications/notifications.service';
import { lireConfigCircuitNotes } from './circuit-notes.config';
import type { LotContexte } from './decideurs-circuit-notes.service';
import type { LotNotesService } from './lot-notes.service';
import { PresentationNotesService, ROLES_PRESENTATION_SANS_RESTRICTION } from './presentation-notes.service';

const LOT_ID = 'lot-1';
const PRES_ID = 'pres-1';
const REPONSE_ID = 'rep-1';
const TITULAIRE = { id: 'titulaire-1', roles: ['ENSEIGNANT'] };
const ETUDIANT = { id: 'user-etu-1', roles: ['ETUDIANT'] };
const PAGE = { page: 1, limit: 20 };
const MAINTENANT = new Date('2026-12-23T10:00:00.000Z');
const JOUR_MS = 24 * 60 * 60 * 1000;

function makeLot(): LotContexte {
  return {
    id: LOT_ID,
    etapeCourante: EtapeCircuitNotes.PRESENTATION_ETUDIANTS,
    version: 4,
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

function makePresentation(overrides: Record<string, unknown> = {}) {
  return {
    id: PRES_ID,
    numero: 1,
    echeance: new Date(MAINTENANT.getTime() + 3 * JOUR_MS),
    clotureeLe: null,
    nombreEtudiants: 3,
    nombreValidees: 1,
    nombreContestees: 0,
    ...overrides,
  };
}

function makeReponseEtudiant() {
  return {
    id: REPONSE_ID,
    etudiantId: 'etu-1',
    reponse: 'EN_ATTENTE',
    motif: null,
    reponduLe: null,
    traiteeLe: null,
    traitement: null,
    presentation: {
      id: PRES_ID,
      numero: 1,
      echeance: makePresentation().echeance,
      lot: {
        id: LOT_ID,
        coursClasseId: 'cc-1',
        anneeId: 'annee-1',
        session: SessionNotes.NORMALE,
        coursClasse: { cours: { codeCours: 'SEDU-101', titre: 'Psychologie' }, classe: { libelle: 'L1 A' } },
        anneeUniversitaire: { libelle: '2026-2027' },
      },
    },
  };
}

function note(type: TypeEpreuve, valeur: string, coursClasseId = 'cc-1') {
  return {
    noteBrute: new Prisma.Decimal(valeur),
    epreuve: { type, coursClasseId },
    inscription: { anneeId: 'annee-1' },
  };
}

function setup(env: Record<string, string> = {}) {
  const prisma = {
    noteEtudiant: {
      findMany: jest
        .fn()
        .mockResolvedValue([
          { inscription: { etudiant: { id: 'etu-1', userId: 'user-etu-1' } } },
          { inscription: { etudiant: { id: 'etu-2', userId: 'user-etu-2' } } },
        ]),
    },
    presentationLotNotes: {
      aggregate: jest.fn().mockResolvedValue({ _max: { numero: null } }),
      create: jest.fn().mockResolvedValue({ id: PRES_ID }),
      findFirst: jest.fn().mockResolvedValue(makePresentation()),
      findUniqueOrThrow: jest
        .fn()
        .mockResolvedValue({ clotureeLe: null, echeance: makePresentation().echeance }),
      update: jest.fn().mockResolvedValue({}),
    },
    reponsePresentationEtudiant: {
      createMany: jest.fn().mockResolvedValue({ count: 2 }),
      count: jest.fn().mockResolvedValue(0),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn().mockResolvedValue({
        etudiant: { userId: ETUDIANT.id },
        presentation: { id: PRES_ID, lotId: LOT_ID },
      }),
      findUniqueOrThrow: jest.fn().mockResolvedValue(makeReponseEtudiant()),
      findFirst: jest.fn().mockResolvedValue({ etudiant: { userId: 'user-etu-2' } }),
      findMany: jest.fn().mockResolvedValue([]),
    },
    lotNotes: {
      findUnique: jest.fn().mockResolvedValue(makeLot()),
      findUniqueOrThrow: jest.fn().mockResolvedValue(makeLot()),
    },
    etudiant: { findUnique: jest.fn().mockResolvedValue({ id: 'etu-1' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    $queryRaw: jest.fn().mockResolvedValue([{ etape: 'PRESENTATION_ETUDIANTS' }]),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(prisma));
  const audit = new AuditService();
  jest.spyOn(audit, 'record');
  jest.spyOn(audit, 'recordConsultation');
  const notifications = { notifier: jest.fn().mockResolvedValue(['n-1']) };
  const lots = { findResumeDansPerimetre: jest.fn().mockResolvedValue({ id: LOT_ID }) };
  const service = new PresentationNotesService(
    prisma as never,
    audit,
    notifications as unknown as NotificationsService,
    lots as unknown as LotNotesService,
    lireConfigCircuitNotes(env),
  );
  return { service, prisma, audit, notifications, lots };
}

describe('PresentationNotesService.ouvrir (N-02b)', () => {
  it('une réponse EN_ATTENTE par étudiant noté, échéance au délai configuré, étudiants notifiés', async () => {
    const { service, prisma, notifications } = setup();

    const resume = await service.ouvrir(prisma as never, makeLot(), MAINTENANT, TITULAIRE.id);

    const echeance = new Date(MAINTENANT.getTime() + 7 * JOUR_MS);
    expect(prisma.noteEtudiant.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          epreuve: { coursClasseId: 'cc-1', type: { not: 'RATTRAPAGE' } },
          inscription: { anneeId: 'annee-1' },
        },
        distinct: ['inscriptionId'],
      }),
    );
    expect(prisma.presentationLotNotes.create).toHaveBeenCalledWith({
      data: { lotId: LOT_ID, numero: 1, ouverteLe: MAINTENANT, echeance, nombreEtudiants: 2 },
      select: { id: true },
    });
    expect(prisma.reponsePresentationEtudiant.createMany).toHaveBeenCalledWith({
      data: [
        { presentationId: PRES_ID, etudiantId: 'etu-1' },
        { presentationId: PRES_ID, etudiantId: 'etu-2' },
      ],
    });
    const notification = notifications.notifier.mock.calls[0][1];
    expect(notification).toEqual(
      expect.objectContaining({
        destinataireIds: ['user-etu-1', 'user-etu-2'],
        titre: 'Notes à vérifier',
        lien: '/etudiant/presentations-notes',
        entity: 'LotNotes',
        entityId: LOT_ID,
      }),
    );
    expect(notification.message).toContain('2026-12-30');
    expect(notifications.notifier.mock.calls[0][2]).toBe(TITULAIRE.id);
    expect(resume).toEqual({
      presentationId: PRES_ID,
      numero: 1,
      echeance: echeance.toISOString(),
      nombreEtudiants: 2,
    });
  });

  it('nouvelle soumission : numéro suivant, délai surchargé par la configuration', async () => {
    const { service, prisma } = setup({ CIRCUIT_NOTES_DELAI_PRESENTATION_JOURS: '2' });
    prisma.presentationLotNotes.aggregate.mockResolvedValue({ _max: { numero: 2 } });

    await service.ouvrir(prisma as never, makeLot(), MAINTENANT, TITULAIRE.id);

    const data = prisma.presentationLotNotes.create.mock.calls[0][0].data;
    expect(data.numero).toBe(3);
    expect(data.echeance).toEqual(new Date(MAINTENANT.getTime() + 2 * JOUR_MS));
  });

  it('un étudiant noté à plusieurs épreuves n’a qu’une réponse', async () => {
    const { service, prisma } = setup();
    prisma.noteEtudiant.findMany.mockResolvedValue([
      { inscription: { etudiant: { id: 'etu-1', userId: 'user-etu-1' } } },
      { inscription: { etudiant: { id: 'etu-1', userId: 'user-etu-1' } } },
    ]);
    await service.ouvrir(prisma as never, makeLot(), MAINTENANT, TITULAIRE.id);
    expect(prisma.reponsePresentationEtudiant.createMany.mock.calls[0][0].data).toHaveLength(1);
  });

  it('aucun étudiant noté : présentation vide, ni réponse ni notification', async () => {
    const { service, prisma, notifications } = setup();
    prisma.noteEtudiant.findMany.mockResolvedValue([]);
    const resume = await service.ouvrir(prisma as never, makeLot(), MAINTENANT, TITULAIRE.id);
    expect(prisma.reponsePresentationEtudiant.createMany).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
    expect(resume.nombreEtudiants).toBe(0);
  });
});

describe('PresentationNotesService.cloturerPourTransmission (N-02b)', () => {
  it('après l’échéance : réponses en attente → SANS_REACTION datées, présentation close et transmise', async () => {
    const { service, prisma } = setup();
    prisma.presentationLotNotes.findFirst.mockResolvedValue(
      makePresentation({ echeance: new Date(MAINTENANT.getTime() - 1000) }),
    );
    prisma.reponsePresentationEtudiant.updateMany.mockResolvedValue({ count: 2 });

    const resume = await service.cloturerPourTransmission(prisma as never, makeLot(), MAINTENANT);

    expect(prisma.reponsePresentationEtudiant.count).toHaveBeenCalledWith({
      where: { presentationId: PRES_ID, reponse: 'CONTESTE', traiteeLe: null },
    });
    expect(prisma.reponsePresentationEtudiant.updateMany).toHaveBeenCalledWith({
      where: { presentationId: PRES_ID, reponse: 'EN_ATTENTE' },
      data: { reponse: 'SANS_REACTION', reponduLe: MAINTENANT },
    });
    expect(prisma.presentationLotNotes.update).toHaveBeenCalledWith({
      where: { id: PRES_ID },
      data: { clotureeLe: MAINTENANT, nombreSansReaction: 2, transmise: true },
    });
    expect(resume).toEqual({
      numero: 1,
      nombreEtudiants: 3,
      nombreValidees: 1,
      nombreContestees: 0,
      nombreSansReaction: 2,
    });
  });

  it('avant l’échéance, tous les étudiants ayant répondu : transmission anticipée', async () => {
    const { service, prisma } = setup();
    prisma.presentationLotNotes.findFirst.mockResolvedValue(
      makePresentation({ nombreValidees: 2, nombreContestees: 1 }),
    );
    prisma.reponsePresentationEtudiant.updateMany.mockResolvedValue({ count: 0 });

    const resume = await service.cloturerPourTransmission(prisma as never, makeLot(), MAINTENANT);
    expect(resume.nombreSansReaction).toBe(0);
    expect(prisma.presentationLotNotes.update).toHaveBeenCalled();
  });

  it('avant l’échéance, des étudiants sans réponse : 409, aucune écriture', async () => {
    const { service, prisma } = setup();
    await expect(
      service.cloturerPourTransmission(prisma as never, makeLot(), MAINTENANT),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.reponsePresentationEtudiant.updateMany).not.toHaveBeenCalled();
    expect(prisma.presentationLotNotes.update).not.toHaveBeenCalled();
  });

  it('contestation non traitée : 409 même après l’échéance', async () => {
    const { service, prisma } = setup();
    prisma.presentationLotNotes.findFirst.mockResolvedValue(
      makePresentation({ echeance: new Date(MAINTENANT.getTime() - 1000), nombreContestees: 1 }),
    );
    prisma.reponsePresentationEtudiant.count.mockResolvedValue(1);

    await expect(service.cloturerPourTransmission(prisma as never, makeLot(), MAINTENANT)).rejects.toThrow(
      /1 contestation\(s\)/,
    );
    expect(prisma.presentationLotNotes.update).not.toHaveBeenCalled();
  });

  it('lot sans présentation (entré dans le circuit avant N-02b) : transmissible, tracé', async () => {
    const { service, prisma } = setup();
    prisma.presentationLotNotes.findFirst.mockResolvedValue(null);
    await expect(service.cloturerPourTransmission(prisma as never, makeLot(), MAINTENANT)).resolves.toEqual({
      presentation: null,
    });
    expect(prisma.presentationLotNotes.update).not.toHaveBeenCalled();
  });

  it('présentation déjà close (lot renvoyé par la section) : transmissible sans nouvelle clôture', async () => {
    const { service, prisma } = setup();
    prisma.presentationLotNotes.findFirst.mockResolvedValue(makePresentation({ clotureeLe: MAINTENANT }));
    await expect(service.cloturerPourTransmission(prisma as never, makeLot(), MAINTENANT)).resolves.toEqual({
      numero: 1,
      dejaCloturee: true,
    });
    expect(prisma.reponsePresentationEtudiant.count).not.toHaveBeenCalled();
    expect(prisma.presentationLotNotes.update).not.toHaveBeenCalled();
  });
});

describe('PresentationNotesService.interrompre (N-02b)', () => {
  it('présentation ouverte : close non transmise, réponses en attente comptées sans être modifiées', async () => {
    const { service, prisma } = setup();
    prisma.reponsePresentationEtudiant.count.mockResolvedValue(2);

    const resume = await service.interrompre(prisma as never, makeLot(), MAINTENANT);

    expect(prisma.presentationLotNotes.update).toHaveBeenCalledWith({
      where: { id: PRES_ID },
      data: { clotureeLe: MAINTENANT, nombreSansReaction: 2, transmise: false },
    });
    expect(prisma.reponsePresentationEtudiant.updateMany).not.toHaveBeenCalled();
    expect(resume).toEqual({ numero: 1, interrompue: true });
  });

  it.each([null, makePresentation({ clotureeLe: MAINTENANT })])(
    'rien à interrompre (%#) : null',
    async (p) => {
      const { service, prisma } = setup();
      prisma.presentationLotNotes.findFirst.mockResolvedValue(p);
      await expect(service.interrompre(prisma as never, makeLot(), MAINTENANT)).resolves.toBeNull();
      expect(prisma.presentationLotNotes.update).not.toHaveBeenCalled();
    },
  );
});

describe('PresentationNotesService.repondre (N-02b)', () => {
  beforeAll(() => jest.useFakeTimers({ now: MAINTENANT, doNotFake: ['nextTick', 'setImmediate'] }));
  afterAll(() => jest.useRealTimers());

  it('validation : réponse enregistrée une fois, compteur incrémenté, audit sans motif, aucune notification', async () => {
    const { service, prisma, audit, notifications } = setup();
    prisma.noteEtudiant.findMany.mockResolvedValue([note(TypeEpreuve.CC, '11')]);

    const resultat = await service.repondre(REPONSE_ID, { reponse: 'VALIDE', motif: 'ignoré' }, ETUDIANT);

    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.reponsePresentationEtudiant.updateMany).toHaveBeenCalledWith({
      where: { id: REPONSE_ID, reponse: 'EN_ATTENTE' },
      data: { reponse: 'VALIDE', motif: null, reponduLe: MAINTENANT },
    });
    expect(prisma.presentationLotNotes.update).toHaveBeenCalledWith({
      where: { id: PRES_ID },
      data: { nombreValidees: { increment: 1 } },
    });
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'UPDATE',
      entity: 'ReponsePresentationEtudiant',
      entityId: REPONSE_ID,
      actorId: ETUDIANT.id,
      details: { presentationId: PRES_ID, lotId: LOT_ID, reponse: 'VALIDE' },
    });
    expect(notifications.notifier).not.toHaveBeenCalled();
    expect(resultat.reponseId).toBe(REPONSE_ID);
    expect(resultat.notes).toEqual([{ epreuveType: 'CC', note: 11 }]);
  });

  it('contestation : motif conservé dans la réponse, titulaire notifié sans le motif ni l’étudiant', async () => {
    const { service, prisma, notifications } = setup();
    prisma.noteEtudiant.findMany.mockResolvedValue([]);

    await service.repondre(REPONSE_ID, { reponse: 'CONTESTE', motif: '  Note de TP oubliée  ' }, ETUDIANT);

    expect(prisma.reponsePresentationEtudiant.updateMany.mock.calls[0][0].data).toEqual({
      reponse: 'CONTESTE',
      motif: 'Note de TP oubliée',
      reponduLe: MAINTENANT,
    });
    expect(prisma.presentationLotNotes.update.mock.calls[0][0].data).toEqual({
      nombreContestees: { increment: 1 },
    });
    const notification = notifications.notifier.mock.calls[0][1];
    expect(notification).toEqual(
      expect.objectContaining({
        destinataireIds: [TITULAIRE.id],
        titre: 'Contestation de notes',
        lien: `/pedagogie/lots-notes/${LOT_ID}/presentation`,
      }),
    );
    expect(notification.message).not.toContain('TP oubliée');
    expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain('TP oubliée');
  });

  it('contestation sans motif (appel interne) : 409 avant toute transaction', async () => {
    const { service, prisma } = setup();
    await expect(
      service.repondre(REPONSE_ID, { reponse: 'CONTESTE', motif: '   ' }, ETUDIANT),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([null, { etudiant: { userId: 'autre' }, presentation: { id: PRES_ID, lotId: LOT_ID } }])(
    'réponse inexistante ou d’un autre étudiant (%#) : 404',
    async (ligne) => {
      const { service, prisma } = setup();
      prisma.reponsePresentationEtudiant.findUnique.mockResolvedValue(ligne);
      await expect(service.repondre(REPONSE_ID, { reponse: 'VALIDE' }, ETUDIANT)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('lot qui n’est plus en présentation : 409, aucune écriture', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw.mockResolvedValue([{ etape: 'SECTION' }]);
    await expect(service.repondre(REPONSE_ID, { reponse: 'VALIDE' }, ETUDIANT)).rejects.toThrow(/close/);
    expect(prisma.reponsePresentationEtudiant.updateMany).not.toHaveBeenCalled();
  });

  it('présentation close : 409', async () => {
    const { service, prisma } = setup();
    prisma.presentationLotNotes.findUniqueOrThrow.mockResolvedValue({
      clotureeLe: MAINTENANT,
      echeance: makePresentation().echeance,
    });
    await expect(service.repondre(REPONSE_ID, { reponse: 'VALIDE' }, ETUDIANT)).rejects.toThrow(/close/);
  });

  it('échéance dépassée : 409', async () => {
    const { service, prisma } = setup();
    prisma.presentationLotNotes.findUniqueOrThrow.mockResolvedValue({
      clotureeLe: null,
      echeance: new Date(MAINTENANT.getTime() - 1),
    });
    await expect(service.repondre(REPONSE_ID, { reponse: 'VALIDE' }, ETUDIANT)).rejects.toThrow(/expiré/);
    expect(prisma.reponsePresentationEtudiant.updateMany).not.toHaveBeenCalled();
  });

  it('déjà répondu : 409, ni compteur ni audit', async () => {
    const { service, prisma } = setup();
    prisma.reponsePresentationEtudiant.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.repondre(REPONSE_ID, { reponse: 'VALIDE' }, ETUDIANT)).rejects.toThrow(
      /déjà répondu/,
    );
    expect(prisma.presentationLotNotes.update).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});

describe('PresentationNotesService.mesPresentations (N-02b)', () => {
  it('compte sans dossier étudiant : liste vide, aucune lecture ni audit', async () => {
    const { service, prisma, audit } = setup();
    prisma.etudiant.findUnique.mockResolvedValue(null);
    await expect(service.mesPresentations(PAGE, ETUDIANT)).resolves.toEqual({
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
    });
    expect(prisma.reponsePresentationEtudiant.findMany).not.toHaveBeenCalled();
    expect(audit.recordConsultation).not.toHaveBeenCalled();
  });

  it('présentations ouvertes de l’étudiant, paginées, avec SES notes triées par épreuve, consultation journalisée', async () => {
    const { service, prisma, audit } = setup();
    prisma.reponsePresentationEtudiant.findMany.mockResolvedValue([makeReponseEtudiant()]);
    prisma.reponsePresentationEtudiant.count.mockResolvedValue(21);
    prisma.noteEtudiant.findMany.mockResolvedValue([
      note(TypeEpreuve.EXAMEN, '12.5'),
      note(TypeEpreuve.CC, '14'),
      note(TypeEpreuve.CC, '9', 'autre-cc'),
    ]);

    const resultat = await service.mesPresentations({ page: 2, limit: 20 }, ETUDIANT);

    const requete = prisma.reponsePresentationEtudiant.findMany.mock.calls[0][0];
    expect(requete.where).toEqual({
      etudiantId: 'etu-1',
      presentation: { clotureeLe: null, lot: { etapeCourante: 'PRESENTATION_ETUDIANTS' } },
    });
    expect(requete.skip).toBe(20);
    expect(requete.take).toBe(20);
    expect(prisma.noteEtudiant.findMany.mock.calls[0][0].where.AND[0]).toEqual({
      inscription: { etudiantId: 'etu-1' },
    });
    expect(resultat.meta).toEqual({ total: 21, page: 2, limit: 20, totalPages: 2 });
    expect(resultat.data[0]).toEqual(
      expect.objectContaining({
        reponseId: REPONSE_ID,
        lotId: LOT_ID,
        coursCode: 'SEDU-101',
        reponse: 'EN_ATTENTE',
        notes: [
          { epreuveType: 'CC', note: 14 },
          { epreuveType: 'EXAMEN', note: 12.5 },
        ],
      }),
    );
    expect(audit.recordConsultation).toHaveBeenCalledWith(prisma, {
      entity: 'Etudiant',
      entityId: 'etu-1',
      actorId: ETUDIANT.id,
      details: { objet: 'presentations-notes', page: 2, limit: 20, lignes: 1 },
    });
  });
});

describe('PresentationNotesService.etat (N-02b)', () => {
  it('périmètre vérifié avec les rôles sans restriction, sans élargir à ADMIN implicite', async () => {
    const { service, lots } = setup();
    const CHEF = { id: 'chef', roles: ['CHEF_SECTION'] };
    await service.etat(LOT_ID, PAGE, CHEF);
    expect(lots.findResumeDansPerimetre).toHaveBeenCalledWith(
      LOT_ID,
      CHEF,
      ROLES_PRESENTATION_SANS_RESTRICTION,
    );
    expect(ROLES_PRESENTATION_SANS_RESTRICTION).toEqual(['ADMIN', 'DGA_ETUDES', 'DIRECTEUR_GENERAL']);
  });

  it('lot hors périmètre : la 404 remonte, sans lecture ni audit', async () => {
    const { service, lots, prisma, audit } = setup();
    lots.findResumeDansPerimetre.mockRejectedValue(new NotFoundException());
    await expect(service.etat(LOT_ID, PAGE, TITULAIRE)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.presentationLotNotes.findFirst).not.toHaveBeenCalled();
    expect(audit.recordConsultation).not.toHaveBeenCalled();
  });

  it('lot jamais présenté : liste vide, sans audit', async () => {
    const { service, prisma, audit } = setup();
    prisma.presentationLotNotes.findFirst.mockResolvedValue(null);
    const resultat = await service.etat(LOT_ID, PAGE, TITULAIRE);
    expect(resultat).toEqual({
      lot: { id: LOT_ID },
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
    });
    expect(audit.recordConsultation).not.toHaveBeenCalled();
  });

  it('réponses de la dernière présentation, filtrées, paginées, consultation journalisée', async () => {
    const { service, prisma, audit } = setup();
    prisma.reponsePresentationEtudiant.findMany.mockResolvedValue([
      {
        id: REPONSE_ID,
        reponse: 'CONTESTE',
        motif: 'Erreur',
        reponduLe: MAINTENANT,
        traiteeLe: null,
        traitement: null,
        etudiant: { id: 'etu-1', matriculeUnique: 'MAT-1', utilisateur: { nom: 'Bah', prenom: 'Aïssatou' } },
      },
    ]);
    prisma.reponsePresentationEtudiant.count.mockResolvedValue(1);

    const resultat = await service.etat(LOT_ID, { ...PAGE, reponse: 'CONTESTE' }, TITULAIRE);

    expect(prisma.presentationLotNotes.findFirst.mock.calls[0][0]).toEqual(
      expect.objectContaining({ where: { lotId: LOT_ID }, orderBy: { numero: 'desc' } }),
    );
    expect(prisma.reponsePresentationEtudiant.findMany.mock.calls[0][0].where).toEqual({
      presentationId: PRES_ID,
      reponse: 'CONTESTE',
    });
    expect(resultat.data).toEqual([
      {
        reponseId: REPONSE_ID,
        etudiantId: 'etu-1',
        matricule: 'MAT-1',
        nom: 'Bah',
        prenom: 'Aïssatou',
        reponse: 'CONTESTE',
        motif: 'Erreur',
        reponduLe: MAINTENANT,
        traiteeLe: null,
        traitement: null,
      },
    ]);
    expect(audit.recordConsultation).toHaveBeenCalledWith(prisma, {
      entity: 'LotNotes',
      entityId: LOT_ID,
      actorId: TITULAIRE.id,
      details: { objet: 'presentation', numero: 1, filtre: 'CONTESTE', page: 1, lignes: 1 },
    });
  });
});

describe('PresentationNotesService.traiterContestation (N-02b)', () => {
  const dto = { traitement: 'Note de TP ajoutée au relevé : 13/20.' };

  it('titulaire : contestation traitée une fois, audit sans le texte, étudiant notifié', async () => {
    const { service, prisma, audit, notifications } = setup();

    const resultat = await service.traiterContestation(LOT_ID, REPONSE_ID, dto, TITULAIRE);

    expect(prisma.$queryRaw).toHaveBeenCalled();
    expect(prisma.reponsePresentationEtudiant.findFirst).toHaveBeenCalledWith({
      where: { id: REPONSE_ID, presentationId: PRES_ID },
      select: { etudiant: { select: { userId: true } } },
    });
    const update = prisma.reponsePresentationEtudiant.updateMany.mock.calls[0][0];
    expect(update.where).toEqual({ id: REPONSE_ID, reponse: 'CONTESTE', traiteeLe: null });
    expect(update.data).toEqual({
      traiteeLe: expect.any(Date),
      traitement: dto.traitement,
      traiteParId: TITULAIRE.id,
    });
    expect(audit.record).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        entity: 'ReponsePresentationEtudiant',
        entityId: REPONSE_ID,
        details: { presentationId: PRES_ID, lotId: LOT_ID, traitement: 'CONTESTATION_TRAITEE' },
      }),
    );
    expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain('13/20');
    expect(notifications.notifier.mock.calls[0][1]).toEqual(
      expect.objectContaining({ destinataireIds: ['user-etu-2'], titre: 'Contestation traitée' }),
    );
    expect(resultat).toEqual({ reponseId: REPONSE_ID, traiteeLe: update.data.traiteeLe });
  });

  it.each([
    ['autre enseignant', { id: 'autre', roles: ['ENSEIGNANT'] }],
    ['titulaire sans le rôle ENSEIGNANT', { id: TITULAIRE.id, roles: ['CHEF_SECTION'] }],
    ['ADMIN', { id: 'admin', roles: ['ADMIN'] }],
  ])('%s : 403, aucune transaction', async (_libelle, user) => {
    const { service, prisma } = setup();
    await expect(service.traiterContestation(LOT_ID, REPONSE_ID, dto, user)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('lot introuvable : 404', async () => {
    const { service, prisma } = setup();
    prisma.lotNotes.findUnique.mockResolvedValue(null);
    await expect(service.traiterContestation(LOT_ID, REPONSE_ID, dto, TITULAIRE)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('lot hors présentation ou présentation close : 409', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw.mockResolvedValue([{ etape: 'SAISIE_ENSEIGNANT' }]);
    await expect(service.traiterContestation(LOT_ID, REPONSE_ID, dto, TITULAIRE)).rejects.toBeInstanceOf(
      ConflictException,
    );
    prisma.$queryRaw.mockResolvedValue([{ etape: 'PRESENTATION_ETUDIANTS' }]);
    prisma.presentationLotNotes.findFirst.mockResolvedValue(makePresentation({ clotureeLe: MAINTENANT }));
    await expect(service.traiterContestation(LOT_ID, REPONSE_ID, dto, TITULAIRE)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.reponsePresentationEtudiant.updateMany).not.toHaveBeenCalled();
  });

  it('réponse hors de la présentation en cours : 404', async () => {
    const { service, prisma } = setup();
    prisma.reponsePresentationEtudiant.findFirst.mockResolvedValue(null);
    await expect(service.traiterContestation(LOT_ID, REPONSE_ID, dto, TITULAIRE)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('pas une contestation, ou déjà traitée : 409, ni audit ni notification', async () => {
    const { service, prisma, notifications } = setup();
    prisma.reponsePresentationEtudiant.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.traiterContestation(LOT_ID, REPONSE_ID, dto, TITULAIRE)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
    expect(notifications.notifier).not.toHaveBeenCalled();
  });
});
