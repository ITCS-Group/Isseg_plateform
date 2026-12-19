import { NotFoundException } from '@nestjs/common';
import { StatutPaiement } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { RegularityService } from './regularity.service';

interface PrismaMock {
  etudiant: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
}

const MATRICULE = 'ISSEG-2024-0123';

function makeEtudiant(overrides: Record<string, unknown> = {}) {
  return {
    id: 'etu-1',
    matriculeUnique: MATRICULE,
    inscriptions: [
      {
        id: 'insc-1',
        estActive: true,
        frais: {
          montantTotal: 1_000_000,
          montantPaye: 1_000_000,
          statutPaiement: StatutPaiement.PAYE,
          transactions: [{ dateTransaction: new Date('2026-09-01T00:00:00.000Z') }],
        },
      },
    ],
    ...overrides,
  };
}

describe('RegularityService — checkRegularity', () => {
  let service: RegularityService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      etudiant: { findUnique: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    service = new RegularityService(prisma as never, new AuditService());
  });

  it('checkRegularity (appel interne, ex. Bibliothèque) n\'écrit aucun journal de consultation', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());

    await service.checkRegularity(MATRICULE);

    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('1 — étudiant introuvable → NotFoundException', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(null);

    await expect(service.checkRegularity(MATRICULE)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('2 — aucune inscription active → isRegular false avec motif', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant({ inscriptions: [] }));

    const result = await service.checkRegularity(MATRICULE);

    expect(result).toEqual({
      isRegular: false,
      reason: 'Aucune inscription active trouvée pour cet étudiant.',
    });
  });

  it('3 — aucun dossier FraisScolarite pour l’inscription active → isRegular false', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(
      makeEtudiant({ inscriptions: [{ id: 'insc-1', estActive: true, frais: null }] }),
    );

    const result = await service.checkRegularity(MATRICULE);

    expect(result.isRegular).toBe(false);
    expect(result.reason).toContain('Aucun dossier de frais');
  });

  it('4 — statutPaiement EN_ATTENTE → isRegular false, motif avec montant restant', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(
      makeEtudiant({
        inscriptions: [
          {
            id: 'insc-1',
            estActive: true,
            frais: {
              montantTotal: 1_000_000,
              montantPaye: 0,
              statutPaiement: StatutPaiement.EN_ATTENTE,
              transactions: [],
            },
          },
        ],
      }),
    );

    const result = await service.checkRegularity(MATRICULE);

    expect(result.isRegular).toBe(false);
    expect(result.reason).toContain('1000000');
    expect(result.reason).toContain('EN_ATTENTE');
  });

  it('5 — statutPaiement PARTIEL → isRegular false, montant restant correct', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(
      makeEtudiant({
        inscriptions: [
          {
            id: 'insc-1',
            estActive: true,
            frais: {
              montantTotal: 1_000_000,
              montantPaye: 400_000,
              statutPaiement: StatutPaiement.PARTIEL,
              transactions: [{ dateTransaction: new Date('2026-09-01T00:00:00.000Z') }],
            },
          },
        ],
      }),
    );

    const result = await service.checkRegularity(MATRICULE);

    expect(result.isRegular).toBe(false);
    expect(result.reason).toContain('600000');
  });

  it('6 — statutPaiement PAYE avec transaction complétée → isRegular true + lastPaymentDate', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());

    const result = await service.checkRegularity(MATRICULE);

    expect(result).toEqual({
      isRegular: true,
      lastPaymentDate: new Date('2026-09-01T00:00:00.000Z'),
    });
  });

  it('7 — statutPaiement PAYE sans transaction COMPLETEE trouvée → isRegular true, lastPaymentDate undefined', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(
      makeEtudiant({
        inscriptions: [
          {
            id: 'insc-1',
            estActive: true,
            frais: {
              montantTotal: 1_000_000,
              montantPaye: 1_000_000,
              statutPaiement: StatutPaiement.PAYE,
              transactions: [],
            },
          },
        ],
      }),
    );

    const result = await service.checkRegularity(MATRICULE);

    expect(result.isRegular).toBe(true);
    expect(result.lastPaymentDate).toBeUndefined();
  });

  it('8 — la requête Prisma filtre bien sur estActive et matriculeUnique', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());

    await service.checkRegularity(MATRICULE);

    expect(prisma.etudiant.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { matriculeUnique: MATRICULE } }),
    );
    const call = prisma.etudiant.findUnique.mock.calls[0][0];
    expect(call.include.inscriptions.where).toEqual({ estActive: true });
  });
});

// ── Journal de consultation (P0-06) et réponse selon le rôle ────────────────
describe('RegularityService — consultRegularity', () => {
  const ACTOR = 'user-bibliothecaire-1';
  const BIBLIOTHECAIRE = { id: ACTOR, roles: ['BIBLIOTHECAIRE'] };
  const SCOLARITE = { id: 'user-scolarite-1', roles: ['SCOLARITE'] };
  const ADMIN = { id: 'user-admin-1', roles: ['ADMIN'] };

  let service: RegularityService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      etudiant: { findUnique: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    audit = new AuditService();
    jest.spyOn(audit, 'recordConsultation');
    service = new RegularityService(prisma as never, audit);
  });

  const auditData = () => prisma.auditLog.create.mock.calls[0][0].data;

  /** Étudiant non régulier : frais PARTIEL, 600 000 GNF restants, un paiement. */
  const etudiantNonRegulier = () =>
    makeEtudiant({
      inscriptions: [
        {
          id: 'insc-1',
          estActive: true,
          frais: {
            montantTotal: 1_000_000,
            montantPaye: 400_000,
            statutPaiement: StatutPaiement.PARTIEL,
            transactions: [{ dateTransaction: new Date('2026-09-01T00:00:00.000Z') }],
          },
        },
      ],
    });

  it('écrit UNE entrée READ, entityId = matricule consulté, via this.prisma', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());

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
    prisma.etudiant.findUnique.mockResolvedValue(etudiantNonRegulier());

    const result = await service.consultRegularity(MATRICULE, user);

    expect(result).toEqual({
      isRegular: false,
      reason: 'Frais de scolarité non soldés (600000 GNF restant, statut: PARTIEL).',
    });
  });

  it.each([
    ['SCOLARITE', SCOLARITE],
    ['ADMIN', ADMIN],
  ])('%s : réponse complète (lastPaymentDate) pour un étudiant régulier', async (_role, user) => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());

    const result = await service.consultRegularity(MATRICULE, user);

    expect(result).toEqual({
      isRegular: true,
      lastPaymentDate: new Date('2026-09-01T00:00:00.000Z'),
    });
  });

  it.each([
    ['non régulier', etudiantNonRegulier, false],
    ['régulier', () => makeEtudiant(), true],
  ])(
    'BIBLIOTHECAIRE : étudiant %s → { isRegular } uniquement, sans motif ni date',
    async (_libelle, etudiant, attendu) => {
      prisma.etudiant.findUnique.mockResolvedValue(etudiant());

      const result = await service.consultRegularity(MATRICULE, BIBLIOTHECAIRE);

      expect(result).toStrictEqual({ isRegular: attendu });
      expect(Object.keys(result)).toEqual(['isRegular']);
      expect(result).not.toHaveProperty('reason');
      expect(result).not.toHaveProperty('lastPaymentDate');
    },
  );

  it('le motif et le montant restant dû ne sont jamais recopiés dans le journal', async () => {
    for (const user of [BIBLIOTHECAIRE, SCOLARITE, ADMIN]) {
      prisma.auditLog.create.mockClear();
      prisma.etudiant.findUnique.mockResolvedValue(etudiantNonRegulier());

      await service.consultRegularity(MATRICULE, user);

      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
      expect(auditData().details).toEqual({ isRegular: false });
      expect(JSON.stringify(auditData())).not.toContain('600000');
      expect(JSON.stringify(auditData())).not.toContain('Frais de scolarité');
    }
  });

  it('un échec d\'écriture de l\'audit fait échouer la consultation', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());
    prisma.auditLog.create.mockRejectedValue(new Error('boom audit'));

    await expect(service.consultRegularity(MATRICULE, BIBLIOTHECAIRE)).rejects.toThrow(
      'boom audit',
    );
  });

  it.each([
    ['BIBLIOTHECAIRE', BIBLIOTHECAIRE],
    ['SCOLARITE', SCOLARITE],
  ])('%s : matricule inconnu (404), aucune donnée révélée, aucun audit', async (_role, user) => {
    prisma.etudiant.findUnique.mockResolvedValue(null);

    await expect(service.consultRegularity(MATRICULE, user)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});
