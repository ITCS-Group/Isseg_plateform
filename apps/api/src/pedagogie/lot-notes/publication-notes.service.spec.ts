import { ConflictException, NotFoundException } from '@nestjs/common';
import { EtapeCircuitNotes, Prisma, SessionNotes, TypeEpreuve } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import type { LotNotesService } from './lot-notes.service';
import { PublicationNotesService, ROLES_DEPOT_SANS_RESTRICTION } from './publication-notes.service';

const LOT_ID = 'lot-1';
const SCOLARITE = { id: 'scol-1', roles: ['SCOLARITE'] };
const ETUDIANT = { id: 'user-etu-1', roles: ['ETUDIANT'] };
const PAGE = { page: 1, limit: 20 };
const PUBLIE_LE = new Date('2026-12-22T15:00:00.000Z');

function makeLotResume(etape: EtapeCircuitNotes = EtapeCircuitNotes.PUBLIE) {
  return {
    id: LOT_ID,
    coursClasseId: 'cc-1',
    anneeId: 'annee-1',
    session: SessionNotes.NORMALE,
    etapeCourante: etape,
    version: 7,
    publieLe: etape === EtapeCircuitNotes.PUBLIE ? PUBLIE_LE : null,
    createdAt: PUBLIE_LE,
    updatedAt: PUBLIE_LE,
    coursCode: 'SEDU-101',
    coursTitre: 'Psychologie',
    classeCode: 'L1-A',
    classeLibelle: 'L1 A',
    anneeLibelle: '2026-2027',
  };
}

function note(etudiantId: string, type: TypeEpreuve, valeur: string, coursClasseId = 'cc-1') {
  return {
    noteBrute: new Prisma.Decimal(valeur),
    epreuve: { type, coursClasseId },
    inscription: { etudiantId, anneeId: 'annee-1' },
  };
}

function setup() {
  const prisma = {
    communicationNotesEtudiant: {
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    noteEtudiant: { findMany: jest.fn().mockResolvedValue([]) },
    etudiant: { findUnique: jest.fn().mockResolvedValue({ id: 'etu-1' }) },
    auditLog: { create: jest.fn().mockResolvedValue({}), createMany: jest.fn().mockResolvedValue({}) },
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(prisma));
  const audit = new AuditService();
  jest.spyOn(audit, 'recordConsultation');
  jest.spyOn(audit, 'recordMany');
  const lots = {
    findResumeDansPerimetre: jest.fn().mockResolvedValue(makeLotResume()),
    findPubliesDansPerimetre: jest.fn().mockResolvedValue({ data: [], meta: {} }),
  };
  const service = new PublicationNotesService(prisma as never, audit, lots as unknown as LotNotesService);
  return { service, prisma, audit, lots };
}

describe('PublicationNotesService.depots (N-04)', () => {
  it('liste avec les rôles du dépôt, sans audit (aucune note)', async () => {
    const { service, lots, prisma } = setup();
    const query = { ...PAGE, q: 'psycho' };
    await service.depots(query, SCOLARITE);
    expect(lots.findPubliesDansPerimetre).toHaveBeenCalledWith(query, SCOLARITE, ROLES_DEPOT_SANS_RESTRICTION);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});

describe('PublicationNotesService.depot (N-04)', () => {
  const communication = (id: string, nom: string, consulteLe: Date | null = null) => ({
    misADispositionLe: PUBLIE_LE,
    consulteLe,
    etudiant: { id, matriculeUnique: `MAT-${id}`, ine: null, utilisateur: { nom, prenom: 'P' } },
  });

  it('vérifie le périmètre avec les rôles du dépôt (SCOLARITE comprise)', async () => {
    const { service, lots } = setup();
    await service.depot(LOT_ID, PAGE, SCOLARITE);
    expect(lots.findResumeDansPerimetre).toHaveBeenCalledWith(
      LOT_ID,
      SCOLARITE,
      ROLES_DEPOT_SANS_RESTRICTION,
    );
    expect(ROLES_DEPOT_SANS_RESTRICTION).toEqual(['ADMIN', 'DGA_ETUDES', 'DIRECTEUR_GENERAL', 'SCOLARITE']);
  });

  it('lot hors périmètre : la 404 du service des lots remonte, sans lecture ni audit', async () => {
    const { service, lots, prisma } = setup();
    lots.findResumeDansPerimetre.mockRejectedValue(new NotFoundException());
    await expect(service.depot(LOT_ID, PAGE, SCOLARITE)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.communicationNotesEtudiant.findMany).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('lot non publié → 409, sans lecture ni audit', async () => {
    const { service, lots, prisma } = setup();
    lots.findResumeDansPerimetre.mockResolvedValue(makeLotResume(EtapeCircuitNotes.GRAND_CONSEIL));
    await expect(service.depot(LOT_ID, PAGE, SCOLARITE)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.communicationNotesEtudiant.findMany).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('étudiants paginés par nom, notes du lot triées par épreuve, consultation journalisée', async () => {
    const { service, prisma, audit } = setup();
    const consulte = new Date('2026-12-23T08:00:00.000Z');
    prisma.communicationNotesEtudiant.findMany.mockResolvedValue([
      communication('etu-1', 'BAH', consulte),
      communication('etu-2', 'CAMARA'),
    ]);
    prisma.communicationNotesEtudiant.count.mockResolvedValue(41);
    prisma.noteEtudiant.findMany.mockResolvedValue([
      note('etu-1', TypeEpreuve.EXAMEN, '12.5'),
      note('etu-1', TypeEpreuve.CC, '14'),
      note('etu-2', TypeEpreuve.EXAMEN, '9'),
    ]);

    const resultat = await service.depot(LOT_ID, { page: 2, limit: 20 }, SCOLARITE);

    const args = prisma.communicationNotesEtudiant.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ lotId: LOT_ID });
    expect(args.skip).toBe(20);
    expect(args.take).toBe(20);
    expect(args.orderBy[0]).toEqual({ etudiant: { utilisateur: { nom: 'asc' } } });
    expect(prisma.noteEtudiant.findMany.mock.calls[0][0].where).toEqual({
      AND: [
        {
          epreuve: { coursClasseId: 'cc-1', type: { not: 'RATTRAPAGE' } },
          inscription: { anneeId: 'annee-1' },
        },
        { inscription: { etudiantId: { in: ['etu-1', 'etu-2'] } } },
      ],
    });

    expect(resultat.lot.id).toBe(LOT_ID);
    expect(resultat.meta).toEqual({ total: 41, page: 2, limit: 20, totalPages: 3 });
    expect(resultat.data).toEqual([
      {
        etudiantId: 'etu-1',
        matricule: 'MAT-etu-1',
        ine: null,
        nom: 'BAH',
        prenom: 'P',
        misADispositionLe: PUBLIE_LE,
        consulteLe: consulte,
        notes: [
          { epreuveType: 'CC', note: 14 },
          { epreuveType: 'EXAMEN', note: 12.5 },
        ],
      },
      expect.objectContaining({
        etudiantId: 'etu-2',
        consulteLe: null,
        notes: [{ epreuveType: 'EXAMEN', note: 9 }],
      }),
    ]);
    expect(audit.recordConsultation).toHaveBeenCalledWith(prisma, {
      entity: 'LotNotes',
      entityId: LOT_ID,
      actorId: SCOLARITE.id,
      details: { objet: 'depot', page: 2, limit: 20, lignes: 2 },
    });
  });

  it('page vide : aucune requête sur les notes', async () => {
    const { service, prisma } = setup();
    const resultat = await service.depot(LOT_ID, PAGE, SCOLARITE);
    expect(prisma.noteEtudiant.findMany).not.toHaveBeenCalled();
    expect(resultat.data).toEqual([]);
  });
});

describe('PublicationNotesService.resultatsEtudiant (N-04)', () => {
  const communique = (
    id: string,
    consulteLe: Date | null,
    lotId: string,
    coursClasseId: string,
    session: SessionNotes = SessionNotes.NORMALE,
  ) => ({
    id,
    consulteLe,
    lotId,
    coursClasseId,
    anneeId: 'annee-1',
    session,
    publieLe: PUBLIE_LE,
    codeCours: `C-${lotId}`,
    titre: `Cours ${lotId}`,
    anneeLibelle: '2026-2027',
  });
  const noteLue = (type: TypeEpreuve, valeur: string, coursClasseId = 'cc-1') => ({
    noteBrute: new Prisma.Decimal(valeur),
    type,
    coursClasseId,
    anneeId: 'annee-1',
  });
  /** Requêtes SQL dans l'ordre : lots communiqués, notes, puis première consultation. */
  const repondre = (prisma: ReturnType<typeof setup>['prisma'], ...reponses: unknown[][]) =>
    reponses.forEach((r) => prisma.$queryRaw.mockResolvedValueOnce(r));

  it('compte sans fiche étudiant : liste vide, sans autre requête', async () => {
    const { service, prisma } = setup();
    prisma.etudiant.findUnique.mockResolvedValue(null);

    await expect(service.resultatsEtudiant(PAGE, ETUDIANT)).resolves.toEqual({
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
    });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('ses seuls lots publiés, plus récents d’abord, notes rattachées à chaque lot', async () => {
    const { service, prisma } = setup();
    const deja = new Date('2026-12-22T18:00:00.000Z');
    repondre(
      prisma,
      [
        communique('com-1', deja, 'lot-1', 'cc-1'),
        communique('com-2', deja, 'lot-2', 'cc-2', SessionNotes.RATTRAPAGE),
      ],
      [
        noteLue(TypeEpreuve.EXAMEN, '11'),
        noteLue(TypeEpreuve.RATTRAPAGE, '13', 'cc-2'),
        // Note de session normale du cours 2 : hors du lot de rattrapage.
        noteLue(TypeEpreuve.EXAMEN, '6', 'cc-2'),
      ],
    );
    prisma.communicationNotesEtudiant.count.mockResolvedValue(2);

    const resultat = await service.resultatsEtudiant(PAGE, ETUDIANT);

    expect(prisma.etudiant.findUnique).toHaveBeenCalledWith({
      where: { userId: ETUDIANT.id },
      select: { id: true },
    });
    expect(prisma.communicationNotesEtudiant.count).toHaveBeenCalledWith({
      where: { etudiantId: 'etu-1', lot: { etapeCourante: 'PUBLIE' } },
    });
    // Le filtre et l'ordre sont en SQL : vérifiés par transitions-lot-notes.integration-spec.ts.
    const parametres = prisma.$queryRaw.mock.calls.map((appel) => appel.slice(1));
    expect(parametres).toEqual([
      ['etu-1', 20, 0],
      // Une seule requête de notes, quel que soit le nombre de lots affichés.
      ['etu-1', ['annee-1'], ['cc-1', 'cc-2']],
    ]);

    expect(resultat.data).toEqual([
      {
        lotId: 'lot-1',
        coursCode: 'C-lot-1',
        coursTitre: 'Cours lot-1',
        anneeLibelle: '2026-2027',
        session: 'NORMALE',
        publieLe: PUBLIE_LE,
        consulteLe: deja,
        notes: [{ epreuveType: 'EXAMEN', note: 11 }],
      },
      expect.objectContaining({
        lotId: 'lot-2',
        session: 'RATTRAPAGE',
        notes: [{ epreuveType: 'RATTRAPAGE', note: 13 }],
      }),
    ]);
  });

  it('première consultation : datée une seule fois, auditée par communication, plus la lecture', async () => {
    const { service, prisma, audit } = setup();
    const deja = new Date('2026-12-22T18:00:00.000Z');
    const maintenant = new Date('2026-12-23T09:00:00.000Z');
    repondre(
      prisma,
      [communique('com-1', null, 'lot-1', 'cc-1'), communique('com-2', deja, 'lot-2', 'cc-2')],
      [],
      [{ id: 'com-1', consulteLe: maintenant }],
    );

    const resultat = await service.resultatsEtudiant(PAGE, ETUDIANT);

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(3);
    // Seules les communications non consultées sont passées à la mise à jour.
    expect(prisma.$queryRaw.mock.calls[2].slice(1)).toEqual([['com-1']]);
    expect(audit.recordMany).toHaveBeenCalledWith(prisma, [
      {
        action: 'UPDATE',
        entity: 'CommunicationNotesEtudiant',
        entityId: 'com-1',
        actorId: ETUDIANT.id,
        details: { consulteLe: maintenant.toISOString() },
      },
    ]);
    expect(audit.recordConsultation).toHaveBeenCalledWith(prisma, {
      entity: 'Etudiant',
      entityId: 'etu-1',
      actorId: ETUDIANT.id,
      details: { objet: 'resultats', page: 1, limit: 20, lignes: 2 },
    });
    expect(resultat.data.map((r) => r.consulteLe)).toEqual([maintenant, deja]);
  });

  it('tout déjà consulté : aucune mise à jour, la lecture reste journalisée', async () => {
    const { service, prisma, audit } = setup();
    repondre(prisma, [communique('com-1', PUBLIE_LE, 'lot-1', 'cc-1')]);

    await service.resultatsEtudiant(PAGE, ETUDIANT);

    // Les deux lectures, sans la mise à jour.
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(audit.recordMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(audit.recordConsultation).toHaveBeenCalledTimes(1);
  });

  it('trace de lecture impossible : aucune note n’est rendue', async () => {
    const { service, prisma } = setup();
    prisma.auditLog.create.mockRejectedValue(new Error('audit indisponible'));

    await expect(service.resultatsEtudiant(PAGE, ETUDIANT)).rejects.toThrow('audit indisponible');
  });

  it('consultée entre-temps par une lecture simultanée : date relue, pas de second audit', async () => {
    const { service, prisma, audit } = setup();
    const autreOnglet = new Date('2026-12-23T09:00:00.000Z');
    repondre(prisma, [communique('com-1', null, 'lot-1', 'cc-1')]);
    prisma.communicationNotesEtudiant.findMany.mockResolvedValueOnce([
      { id: 'com-1', consulteLe: autreOnglet },
    ]);

    const resultat = await service.resultatsEtudiant(PAGE, ETUDIANT);

    expect(resultat.data[0].consulteLe).toEqual(autreOnglet);
    expect(audit.recordMany).not.toHaveBeenCalled();
    expect(audit.recordConsultation).toHaveBeenCalledTimes(1);
  });

  it('aucun résultat publié : ni requête de notes ni mise à jour, lecture journalisée', async () => {
    const { service, prisma, audit } = setup();
    const resultat = await service.resultatsEtudiant(PAGE, ETUDIANT);
    expect(resultat.data).toEqual([]);
    // Seule la liste des lots est lue.
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(audit.recordConsultation).toHaveBeenCalledTimes(1);
  });
});
