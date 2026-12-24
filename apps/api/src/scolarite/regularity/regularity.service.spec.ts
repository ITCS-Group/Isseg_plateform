import { NotFoundException } from '@nestjs/common';
import { StatutAbandon } from '@prisma/client';
import { CONFIG_REGULARITE_TEST } from '../../../test/regularite-test';
import { AuditService } from '../../common/audit/audit.service';
import type { ConfigRegularite } from './regularite.config';
import { RegularityService } from './regularity.service';

interface PrismaMock {
  etudiant: { findUnique: jest.Mock };
  preuvePaiementParcoursup: { findFirst: jest.Mock };
  abandon: { findUnique: jest.Mock };
  congeAcademique: { findFirst: jest.Mock };
  auditLog: { create: jest.Mock };
}

const MATRICULE = 'ISSEG-2024-0123';
const DATE_PAIEMENT = new Date('2026-09-01T00:00:00.000Z');

function makeEtudiant(overrides: Record<string, unknown> = {}) {
  return { id: 'etu-1', inscriptions: [{ anneeId: 'annee-1' }], ...overrides };
}

function makePrisma(): PrismaMock {
  return {
    etudiant: { findUnique: jest.fn().mockResolvedValue(makeEtudiant()) },
    preuvePaiementParcoursup: { findFirst: jest.fn().mockResolvedValue({ datePaiement: DATE_PAIEMENT }) },
    abandon: { findUnique: jest.fn().mockResolvedValue(null) },
    congeAcademique: { findFirst: jest.fn().mockResolvedValue(null) },
    auditLog: { create: jest.fn().mockResolvedValue({}) },
  };
}

describe('RegularityService — checkRegularity (S-01b)', () => {
  let prisma: PrismaMock;
  const service = (config: ConfigRegularite = CONFIG_REGULARITE_TEST) =>
    new RegularityService(prisma as never, new AuditService(), config);

  beforeEach(() => {
    prisma = makePrisma();
  });

  it('appel interne (ex. Bibliothèque) : aucun journal de consultation', async () => {
    await service().checkRegularity(MATRICULE);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('étudiant introuvable → NotFoundException', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(null);
    await expect(service().checkRegularity(MATRICULE)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('aucune inscription active → non régulier, sans autre lecture', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant({ inscriptions: [] }));
    expect(await service().checkRegularity(MATRICULE)).toEqual({
      isRegular: false,
      reason: 'Aucune inscription active trouvée pour cet étudiant.',
    });
    expect(prisma.preuvePaiementParcoursup.findFirst).not.toHaveBeenCalled();
  });

  it('preuve en vigueur, aucun abandon → régulier, date de paiement du reçu', async () => {
    expect(await service().checkRegularity(MATRICULE)).toEqual({
      isRegular: true,
      lastPaymentDate: DATE_PAIEMENT,
    });
  });

  it("lit la preuve en vigueur du dossier de l'année de l'inscription active la plus récente", async () => {
    await service().checkRegularity(MATRICULE);
    const requete = prisma.etudiant.findUnique.mock.calls[0][0];
    expect(requete.where).toEqual({ matriculeUnique: MATRICULE });
    expect(requete.select.inscriptions).toMatchObject({
      where: { estActive: true },
      orderBy: { dateInscription: 'desc' },
      take: 1,
    });
    expect(prisma.preuvePaiementParcoursup.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { annuleeLe: null, dossier: { etudiantId: 'etu-1', anneeId: 'annee-1' } },
      }),
    );
    expect(prisma.abandon.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { etudiantId_anneeId: { etudiantId: 'etu-1', anneeId: 'annee-1' } } }),
    );
  });

  it('aucune preuve en vigueur → non régulier', async () => {
    prisma.preuvePaiementParcoursup.findFirst.mockResolvedValue(null);
    expect(await service().checkRegularity(MATRICULE)).toEqual({
      isRegular: false,
      reason: "Aucune preuve de paiement Parcoursup constatée pour l'année de l'inscription active.",
    });
  });

  it.each([StatutAbandon.CONSTATE, StatutAbandon.REPRISE_DEMANDEE, StatutAbandon.REPRISE_REFUSEE])(
    'abandon %s → non régulier',
    async (statut) => {
      prisma.abandon.findUnique.mockResolvedValue({ statut });
      const resultat = await service().checkRegularity(MATRICULE);
      expect(resultat.isRegular).toBe(false);
      expect(resultat.reason).toContain(statut);
    },
  );

  it('reprise accordée → régulier', async () => {
    prisma.abandon.findUnique.mockResolvedValue({ statut: StatutAbandon.REPRISE_ACCORDEE });
    expect((await service().checkRegularity(MATRICULE)).isRegular).toBe(true);
  });

  it('règles débrayées : ni preuve ni abandon lus, inscription active suffisante', async () => {
    prisma.preuvePaiementParcoursup.findFirst.mockResolvedValue(null);
    prisma.abandon.findUnique.mockResolvedValue({ statut: StatutAbandon.CONSTATE });
    const resultat = await service({
      ...CONFIG_REGULARITE_TEST,
      regulariteExigePreuvePaiement: false,
      regulariteBloqueeParAbandon: false,
      regulariteBloqueeParConge: false,
    }).checkRegularity(MATRICULE);
    expect(resultat).toEqual({ isRegular: true, lastPaymentDate: undefined });
    expect(prisma.preuvePaiementParcoursup.findFirst).not.toHaveBeenCalled();
    expect(prisma.abandon.findUnique).not.toHaveBeenCalled();
    expect(prisma.congeAcademique.findFirst).not.toHaveBeenCalled();
  });

  it('congé académique accordé couvrant aujourd’hui → irrégulier, avec la date de fin (S-06)', async () => {
    prisma.congeAcademique.findFirst.mockResolvedValue({ dateFin: new Date('2027-06-30T00:00:00.000Z') });
    expect(await service().checkRegularity(MATRICULE)).toEqual({
      isRegular: false,
      reason: "Congé académique en cours jusqu'au 2027-06-30.",
    });
    const requete = prisma.congeAcademique.findFirst.mock.calls[0][0];
    expect(requete.where).toMatchObject({ etudiantId: 'etu-1', statut: 'ACCORDE' });
    expect(requete.where.dateDebut.lte).toEqual(requete.where.dateFin.gte);
  });
});

// ── Journal de consultation (P0-06) et réponse selon le rôle ────────────────
describe('RegularityService — consultRegularity', () => {
  const ACTOR = 'user-bibliothecaire-1';
  const BIBLIOTHECAIRE = { id: ACTOR, roles: ['BIBLIOTHECAIRE'] };
  const SCOLARITE = { id: 'user-scolarite-1', roles: ['SCOLARITE'] };
  const ADMIN = { id: 'user-admin-1', roles: ['ADMIN'] };
  const MOTIF = "Aucune preuve de paiement Parcoursup constatée pour l'année de l'inscription active.";

  let service: RegularityService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = makePrisma();
    audit = new AuditService();
    jest.spyOn(audit, 'recordConsultation');
    service = new RegularityService(prisma as never, audit, CONFIG_REGULARITE_TEST);
  });

  const auditData = () => prisma.auditLog.create.mock.calls[0][0].data;
  const rendreIrregulier = () => prisma.preuvePaiementParcoursup.findFirst.mockResolvedValue(null);

  it('écrit UNE entrée READ, entityId = matricule consulté, via this.prisma', async () => {
    const result = await service.consultRegularity(MATRICULE, BIBLIOTHECAIRE);

    expect(result.isRegular).toBe(true);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect((audit.recordConsultation as jest.Mock).mock.calls[0][0]).toBe(prisma);
    expect(auditData()).toMatchObject({
      action: 'READ',
      entity: 'RegulariteEtudiant',
      entityId: MATRICULE,
      utilisateurId: ACTOR,
      details: { isRegular: true },
    });
  });

  it.each([
    ['SCOLARITE', SCOLARITE],
    ['ADMIN', ADMIN],
  ])('%s : réponse complète (motif) pour un étudiant non régulier', async (_role, user) => {
    rendreIrregulier();
    expect(await service.consultRegularity(MATRICULE, user)).toEqual({ isRegular: false, reason: MOTIF });
  });

  it.each([
    ['SCOLARITE', SCOLARITE],
    ['ADMIN', ADMIN],
  ])('%s : réponse complète (date de paiement) pour un étudiant régulier', async (_role, user) => {
    expect(await service.consultRegularity(MATRICULE, user)).toEqual({
      isRegular: true,
      lastPaymentDate: DATE_PAIEMENT,
    });
  });

  it.each([
    ['non régulier', true, false],
    ['régulier', false, true],
  ])(
    'BIBLIOTHECAIRE : étudiant %s → { isRegular } uniquement, sans motif ni date',
    async (_libelle, irregulier, attendu) => {
      if (irregulier) rendreIrregulier();

      const result = await service.consultRegularity(MATRICULE, BIBLIOTHECAIRE);

      expect(result).toStrictEqual({ isRegular: attendu });
      expect(Object.keys(result)).toEqual(['isRegular']);
    },
  );

  it("le motif n'est jamais recopié dans le journal", async () => {
    rendreIrregulier();
    for (const user of [BIBLIOTHECAIRE, SCOLARITE, ADMIN]) {
      prisma.auditLog.create.mockClear();

      await service.consultRegularity(MATRICULE, user);

      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
      expect(auditData().details).toEqual({ isRegular: false });
      expect(JSON.stringify(auditData())).not.toContain('Parcoursup');
    }
  });

  it("un échec d'écriture de l'audit fait échouer la consultation", async () => {
    prisma.auditLog.create.mockRejectedValue(new Error('boom audit'));
    await expect(service.consultRegularity(MATRICULE, BIBLIOTHECAIRE)).rejects.toThrow('boom audit');
  });

  it.each([
    ['BIBLIOTHECAIRE', BIBLIOTHECAIRE],
    ['SCOLARITE', SCOLARITE],
  ])('%s : matricule inconnu (404), aucune donnée révélée, aucun audit', async (_role, user) => {
    prisma.etudiant.findUnique.mockResolvedValue(null);

    await expect(service.consultRegularity(MATRICULE, user)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});
